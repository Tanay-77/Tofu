import { hosted, hostedPilot } from "@/server/supabase-pilot";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { reviewCommand } from "@/domain/review-contract";
import { accessFor, reviews } from "@/server/reviews";

export async function POST(request: NextRequest) {
  const denied = () => new NextResponse(null, { status: 403 });
  const origin = request.headers.get("origin");
  // Next normalizes loopback IPs to localhost in nextUrl. Compare the original Host.
  const host = request.headers.get("host");
  if (!host || origin !== request.nextUrl.protocol + "//" + host ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") return denied();
  const parsed = reviewCommand.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  if (parsed.data.type === "approve-live" && process.env.TOFU_TEST_PROVIDER === "bolna") return denied();
  const secure = process.env.NODE_ENV === "production";
  const name = secure ? "__Host-tofu-review" : "tofu-review";
  const previous = z.uuid().safeParse(request.cookies.get(name)?.value);
  if (!previous.success && parsed.data.type !== "open") return denied();
  const owner = previous.data ?? crypto.randomUUID();
  try {
    const cookie = request.cookies.get("__Host-tofu-pilot")?.value;
    const cloud = hosted(process.env) && !!cookie;
    if (cloud && request.nextUrl.protocol !== "https:") return denied();
    const access = accessFor(owner, cookie);
    if (process.env.TOFU_MODE === "live" && secure && access.operator() &&
        request.nextUrl.protocol === "https:" && !process.env.CI && !process.env.VERCEL_ENV) {
      const { productionPilot } = await import("@/server/voice-pilot");
      access.pilot = productionPilot();
    }
    const view = cloud ? await hostedPilot(process.env).review(cookie,owner,parsed.data)
      : parsed.data.type === "approve-live"
      ? await reviews.approveLive(access, parsed.data)
      : reviews.execute(access, parsed.data);
    const response = NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
    if (!previous.success) response.cookies.set(name, owner, {
      httpOnly: true, secure, sameSite: "strict", path: "/",
    });
    return response;
  } catch {
    return denied();
  }
}
