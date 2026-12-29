import "server-only";
import { speechNumbers } from "../../domain/speech-numbers.ts";
import { z } from "zod";
import type { Language } from "../../domain/speech";

type Environment = Record<string, string | undefined>;
export function speechConfig(env: Environment) {
  const simulatedTranscript = env.TOFU_SPEECH === "mock" && env.NODE_ENV === "development";
  const enabled = env.TOFU_SPEECH === "sarvam" && env.NODE_ENV === "production" && !env.CI &&
    (!env.VERCEL_ENV || env.VERCEL_ENV === "production");
  const key = enabled ? env.SARVAM_API_KEY?.trim() : undefined;
  const recognition = env.SARVAM_STT_MODEL || "saaras:v4";
  const voice = env.SARVAM_TTS_MODEL || "bulbul:v3";
  return {
    key, recognition, voice,
    capabilities: {
      transcription: simulatedTranscript || (!!key && recognition === "saaras:v4"),
      synthesis: !!key && voice === "bulbul:v3",
      simulatedTranscript,
    },
  };
}

const transcript = z.object({ transcript: z.string().min(1).max(4000).refine(t => !!t.trim()) });
const audio = z.object({ audios: z.tuple([z.base64().max(4000000)]) });

export function speechProvider(config: ReturnType<typeof speechConfig>, send = fetch, timeout = 15000) {
  async function post(path: string, body: FormData | string, signal: AbortSignal, max: number) {
    if (!config.key) throw new Error("Unavailable");
    const response = await send("https://api.sarvam.ai/" + path, {
      method: "POST", body, redirect: "error", cache: "no-store",
      headers: { "api-subscription-key": config.key,
        ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    });
    if (!response.ok || !response.body) throw new Error("Unavailable");
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new Error("Output too large");
      }
      chunks.push(part.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  }
  return {
    async transcribe(bytes: Uint8Array<ArrayBuffer>, language: Language, signal: AbortSignal) {
      if (!config.capabilities.transcription) throw new Error("Unavailable");
      if (config.capabilities.simulatedTranscript) return "Epson L3250 in Jalgaon";
      const form = new FormData();
      form.set("file", new Blob([bytes], { type: "audio/wav" }), "request.wav");
      form.set("model", config.recognition);
      form.set("mode", "codemix");
      form.set("language_code", language);
      return transcript.parse(await post("speech-to-text", form, signal, 64000)).transcript;
    },
    async synthesize(text: string, language: Language, signal: AbortSignal) {
      if (!config.capabilities.synthesis) throw new Error("Unavailable");
      const result = await post("text-to-speech", JSON.stringify({
        text:speechNumbers(text,language), language_code: language, model: config.voice, speaker: "simran",
        speech_sample_rate: 16000, output_audio_codec: "wav",
      }), signal, 4010000);
      const bytes = Buffer.from(audio.parse(result).audios[0], "base64");
      if (bytes.length <= 44 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
          bytes.toString("ascii", 8, 12) !== "WAVE") throw new Error("Invalid audio");
      return new Uint8Array(bytes);
    },
  };
}
