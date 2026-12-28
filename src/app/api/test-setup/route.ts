import { hosted, hostedPilot, SetupFailure } from "@/server/supabase-pilot";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readBounded } from "@/domain/speech";
import { denied, privateHeaders } from "@/server/call-access";
import { setup, setupEnabled, sessionSeconds } from "@/server/test-setup";
import { voiceChecks } from "@/server/livekit";

const command = z.discriminatedUnion("type", [
  z.strictObject({type:z.literal("login"), code:z.string().trim().max(64)}),
  z.strictObject({type:z.literal("consent"), verifiedOwner:z.literal(true), dailyLimit:z.literal(10).optional()}),
  z.strictObject({type:z.enum(["status","withdraw","logout"])}),
]);
const name = "__Host-tofu-pilot";

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if ((!hosted(process.env) && !setupEnabled(process.env)) || !host || request.nextUrl.protocol !== "https:" ||
      request.headers.get("origin") !== "https://" + host) return denied();
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return denied(415);
  let cmd;
  try {
    const body = await readBounded(request.body,1024);
    cmd = command.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body)));
  } catch { return denied(400); }
  const now = Date.now();
  try {
    let cookie = request.cookies.get(name)?.value;
    let status;
    if (cmd.type === "consent" && hosted(process.env) !== (cmd.dailyLimit === 10)) return denied();
    if (hosted(process.env)) {
      const result = await hostedPilot(process.env).setup(cmd.type,cookie,cmd.type==="login" ? cmd.code : undefined);
      cookie = result.cookie;
      status = result.status;
    } else {
      if (cmd.type === "login") cookie = setup.login(process.env,cmd.code,now) ?? undefined;
      if (!cookie) return denied();
      status = setup.update(process.env,cookie,now,cmd.type === "login" ? "status" : cmd.type);
    }
    const response = NextResponse.json(status ? {...status,voice:voiceChecks(process.env)} : status,
      {headers:privateHeaders});
    if (cmd.type === "login" || cmd.type === "logout") {
      response.cookies.set(name,cmd.type === "login" ? cookie : "",{
        httpOnly:true, secure:true, sameSite:"strict", path:"/", maxAge:cmd.type === "login" ? sessionSeconds : 0,
      });
    }
    return response;
  } catch (error) {
    if (cmd.type === "login" && error instanceof SetupFailure) {
      const status = error.message === "login" ? 403 : 503;
      return NextResponse.json({reason:error.message},{status,headers:privateHeaders});
    }
    return denied();
  }
}
