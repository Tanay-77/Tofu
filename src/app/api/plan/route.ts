import { commandSchema } from "@/domain/enquiry";
import { fixture } from "@/domain/fixture-planner";
import { plan } from "@/domain/planning";
import { sarvam } from "@/server/providers/sarvam";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return new Response(null, { status: 415 });
  const input = commandSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  try {
    const mode = process.env.TOFU_PLANNER || "fixture";
    const key = process.env.SARVAM_API_KEY;
    if (mode !== "fixture" && input.data.type !== "edit") {
      if (mode !== "sarvam" || process.env.NODE_ENV !== "production" ||
          process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production" ||
          process.env.CI || !key?.trim()) throw new Error("Unavailable");
      return Response.json(await plan(input.data, sarvam(key)));
    }
    return Response.json(await plan(input.data, { provider: "fixture", extract: fixture }));
  } catch {
    return new Response(null, { status: 502 });
  }
}
