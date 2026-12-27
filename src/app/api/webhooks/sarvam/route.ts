export const runtime = "nodejs";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "production" || process.env.TOFU_MODE !== "live" ||
      process.env.CI || process.env.VERCEL_ENV) return new Response(null, { status:404 });
  const { receiveWebhook } = await import("@/server/voice-pilot");
  return new Response(null, { status: await receiveWebhook(request, process.env),
    headers: { "Cache-Control":"no-store" } });
}
