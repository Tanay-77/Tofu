import type { NextRequest } from "next/server";
import { z } from "zod";
import { callAccess, denied, privateHeaders } from "@/server/call-access";

export async function GET(request: NextRequest, { params }: { params: Promise<{ executionId:string }> }) {
  const access = callAccess(request, "lookup");
  if (access instanceof Response) return access;
  const id = z.uuid().safeParse((await params).executionId);
  if (!id.success) return denied(404);
  try {
    if ("cloud" in access) {
      const result = await access.cloud.lookup(access.cookie,access.owner,id.data);
      return Response.json(result,{headers:privateHeaders});
    }
    const { lookupExecution } = await import("@/server/voice-pilot");
    const result = await lookupExecution(process.env, access, id.data, fetch);
    return result ? Response.json(result, {headers:privateHeaders}) : denied(404);
  } catch { return denied(502); }
}
