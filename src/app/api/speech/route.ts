import { NextRequest, NextResponse } from "next/server";
import { languageCode, maxBytes, readBounded, summaryRequest, validRecording } from "@/domain/speech";
import { speechConfig, speechProvider } from "@/server/providers/speech";

const secure = process.env.NODE_ENV === "production";
const cookie = secure ? "__Host-tofu-speech" : "tofu-speech";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const sessions = new Map<string, { expires: number; remaining: number }>();
let resetAt = 0;
let budget = 0;

function error(status: number) { return new NextResponse(null, { status, headers }); }

export function GET(request: NextRequest) {
  const capabilities = speechConfig(process.env).capabilities;
  const response = NextResponse.json(capabilities, { headers });
  if (!capabilities.transcription && !capabilities.synthesis) return response;
  if (request.headers.get("sec-fetch-site") !== "same-origin") return response;
  const now = Date.now();
  for (const [id, session] of sessions) if (session.expires <= now) sessions.delete(id);
  if (!sessions.has(request.cookies.get(cookie)?.value ?? "") && sessions.size < 1000) {
    const id = crypto.randomUUID();
    sessions.set(id, { expires: now + 1800000, remaining: 20 });
    response.cookies.set(cookie, id, { secure, httpOnly:true, sameSite:"strict", path:"/", maxAge:1800 });
  }
  return response;
}

export async function POST(request: NextRequest) {
  const session = sessions.get(request.cookies.get(cookie)?.value ?? "");
  const host = request.headers.get("host");
  const now = Date.now();
  if (!host || request.headers.get("origin") !== request.nextUrl.protocol + "//" + host ||
      request.headers.get("sec-fetch-site") !== "same-origin" ||
      !session || session.expires <= now) return error(403);
  if (now >= resetAt) { resetAt = now + 60000; budget = 60; }
  if (session.remaining <= 0 || budget <= 0) return error(429);
  session.remaining--;
  budget--;

  const config = speechConfig(process.env);
  const provider = speechProvider(config);
  const type = request.headers.get("content-type");
  const recording = type === "audio/wav";
  if (!recording && type !== "application/json") return error(415);
  const limit = recording ? maxBytes : 2048;
  if (Number(request.headers.get("content-length")) > limit) return error(413);
  const bytes = await readBounded(request.body, limit).catch(() => null);
  if (!bytes) return error(413);
  try {
    if (recording) {
      const language = languageCode.safeParse(request.headers.get("x-spoken-language"));
      const simulated = config.capabilities.simulatedTranscript;
      if (!language.success || !validRecording(bytes)) return error(400);
      if (!config.capabilities.transcription ||
          request.headers.get("x-transcription") !== (simulated ? "mock" : "live")) return error(503);
      const transcript = await provider.transcribe(bytes, language.data, request.signal);
      return NextResponse.json({ transcript, simulated }, { headers });
    }
    const parsed = summaryRequest.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    if (!parsed.success) return error(400);
    if (!config.capabilities.synthesis) return error(503);
    const audio = await provider.synthesize(parsed.data.text, parsed.data.language, request.signal);
    if (!validRecording(audio)) return error(502);
    return new NextResponse(audio, { headers: { ...headers, "Content-Type":"audio/wav" } });
  } catch (cause) {
    return error(cause instanceof SyntaxError ? 400 : 502);
  }
}
