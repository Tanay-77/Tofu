import type { NextRequest } from "next/server";
import { liveApproval } from "@/domain/review-contract";
import { readBounded } from "@/domain/speech";
import { callAccess, denied, privateHeaders } from "@/server/call-access";
import { reviews } from "@/server/reviews";

export async function POST(request: NextRequest) {
  const access = callAccess(request, "start");
  if (access instanceof Response) return access;
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return denied(415);
  let approval;
  try {
    const input = await readBounded(request.body, 1024);
    approval = liveApproval.parse(JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(input)));
  } catch { return denied(400); }
  try {
    if ("cloud" in access) {
      const result = await access.cloud.review(access.cookie,access.owner,approval);
      return Response.json(result,{headers:privateHeaders});
    }
    const { productionPilot } = await import("@/server/voice-pilot");
    access.pilot = productionPilot();
    if (access.pilot.kind !== "bolna") return denied();
    const result = await reviews.approveLive(access, approval);
    return Response.json(result, {headers:privateHeaders});
  } catch { return denied(); }
}
