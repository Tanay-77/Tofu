import { hosted, hostedPilot } from "@/server/supabase-pilot";
import "server-only";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { accessFor } from "./reviews";

export const privateHeaders = { "Cache-Control":"private, no-store" };
export const denied = (status = 403) => new Response(null, {status, headers:privateHeaders});

// The private pilot authenticates one operator. Issuing new browser cookies cannot reset these limits.
const limits = { start:{ remaining:0, reset:0 }, lookup:{ remaining:0, reset:0 } };
export function callAccess(request: NextRequest, action: keyof typeof limits) {
  const host = request.headers.get("host");
  const owner = z.uuid().safeParse(request.cookies.get("__Host-tofu-review")?.value);
  if (!host || request.nextUrl.protocol !== "https:" || !owner.success ||
      process.env.NODE_ENV !== "production" || process.env.TOFU_MODE !== "live" ||
      process.env.TOFU_TEST_PROVIDER !== "bolna" || process.env.CI ||
      (action === "start" && request.headers.get("origin") !== "https://" + host)) return denied();
  const cookie = request.cookies.get("__Host-tofu-pilot")?.value;
  if (hosted(process.env)) {
    if (!cookie) return denied();
    try { return {cloud:hostedPilot(process.env),cookie,owner:owner.data}; } catch { return denied(); }
  }
  if (process.env.TOFU_PILOT_DEPLOYMENT !== "private-sqlite" || process.env.VERCEL || process.env.VERCEL_ENV)
    return denied();
  const access = accessFor(owner.data, cookie);
  if (!access.operator()) return denied();
  const limit = limits[action];
  if (Date.now() >= limit.reset) {
    limit.remaining = action === "start" ? 4 : 30;
    limit.reset = Date.now() + 60000;
  }
  if (limit.remaining-- <= 0) return denied(429);
  return access;
}
