import { commandSchema } from "@/domain/enquiry";
import { fixture } from "@/domain/fixture-planner";
import { plan, resolveTurn } from "@/domain/planning";
import { sarvam } from "@/server/providers/sarvam";
import { PlanningUnavailable } from "@/domain/planning-error";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return new Response(null, { status: 415 });
  const input = commandSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  try {
    const mode = process.env.TOFU_PLANNER?.trim() || "fixture";
    const key = process.env.SARVAM_API_KEY;
    if (mode !== "fixture" && input.data.type !== "edit") {
      if (mode !== "sarvam" || process.env.NODE_ENV !== "production" ||
          process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production" ||
          process.env.CI || !key?.trim()) throw new PlanningUnavailable("configuration");
      return Response.json(await resolveTurn(input.data, sarvam(key.trim())));
    }
    return Response.json(await plan(input.data, { provider: "fixture", extract: fixture }));
  } catch (error) {
    if (error instanceof PlanningUnavailable)
      return Response.json({reason:error.reason},{status:503,headers:{"Cache-Control":"no-store"}});
    return new Response(null, {status:502});
  }
}
