import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readBounded } from "@/domain/speech";
import { denied, privateHeaders } from "@/server/call-access";
import { setup, setupEnabled, sessionSeconds } from "@/server/test-setup";

const command = z.discriminatedUnion("type", [
  z.strictObject({type:z.literal("login"), code:z.string().max(64)}),
  z.strictObject({type:z.literal("consent"), verifiedOwner:z.literal(true)}),
  z.strictObject({type:z.enum(["status","withdraw","logout"])}),
]);
const name = "__Host-tofu-pilot";

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if (!setupEnabled(process.env) || !host || request.nextUrl.protocol !== "https:" ||
      request.headers.get("origin") !== "https://" + host) return denied();
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return denied(415);
  let cmd;
  try {
    const body = await readBounded(request.body,1024);
    cmd = command.parse(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body)));
  } catch { return denied(400); }
  const now = Date.now();
  try {
    const cookie = cmd.type === "login" ? setup.login(process.env,cmd.code,now) : request.cookies.get(name)?.value;
    if (!cookie) return denied();
    const status = setup.update(process.env,cookie,now,cmd.type === "login" ? "status" : cmd.type);
    const response = NextResponse.json(status,{headers:privateHeaders});
    if (cmd.type === "login" || cmd.type === "logout") {
      response.cookies.set(name,cmd.type === "login" ? cookie : "",{
        httpOnly:true, secure:true, sameSite:"strict", path:"/", maxAge:cmd.type === "login" ? sessionSeconds : 0,
      });
    }
    return response;
  } catch { return denied(); }
}
