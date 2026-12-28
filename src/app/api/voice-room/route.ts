import type { NextRequest } from "next/server";
import { z } from "zod";
import { languageCode, readBounded } from "@/domain/speech";
import { configured, issueRoom } from "@/server/livekit";
import { hosted, hostedPilot } from "@/server/supabase-pilot";
import { setup, setupEnabled } from "@/server/test-setup";
import { denied, privateHeaders } from "@/server/call-access";

let reset = 0, issued = 0;
export async function POST(request:NextRequest) {
  const env = process.env;
  if (!configured(env) || request.nextUrl.protocol !== "https:" ||
    request.headers.get("origin") !== "https://" + request.headers.get("host") ||
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    request.headers.get("content-type") !== "application/json") return denied();
  try {
    const cookie = request.cookies.get("__Host-tofu-pilot")?.value;
    if (!cookie) return denied();
    const body = await readBounded(request.body,128);
    const {language} = z.strictObject({language:languageCode}).parse(JSON.parse(new TextDecoder().decode(body)));
    const signedIn = hosted(env) ? await hostedPilot(env).signedIn(cookie) :
      setupEnabled(env) && !!setup.operator(env,cookie,Date.now());
    if (!signedIn) return denied();
    if (Date.now() >= reset) { reset = Date.now()+60000; issued = 0; }
    if (++issued > 4) return denied(429);
    return Response.json(await issueRoom(env,language,signedIn),{headers:privateHeaders});
  } catch { return denied(); }
}
