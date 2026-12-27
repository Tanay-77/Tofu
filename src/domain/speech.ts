import { z } from "zod";

export const languages = { "en-IN": "English", "hi-IN": "हिन्दी", "mr-IN": "मराठी" } as const;
export const languageCode = z.enum(["en-IN","hi-IN","mr-IN"]);
export type Language = z.infer<typeof languageCode>;
export const capabilities = z.strictObject({
  transcription: z.boolean(), synthesis: z.boolean(), simulatedTranscript: z.boolean(),
});
export const summaryRequest = z.strictObject({
  language: languageCode, text: z.string().min(1).max(300).refine(t => !!t.trim()),
  approved: z.literal(true),
});
export const transcriptResponse = z.strictObject({
  transcript: z.string().min(1).max(4000).refine(t => !!t.trim()), simulated: z.boolean(),
});

export const sampleRate = 16000;
export const seconds = 30;
export const maxBytes = 44 + sampleRate * seconds * 2;

// One canonical PCM layout. Duration follows directly from the actual payload length.
function header(bytes: number) {
  const data = new DataView(new ArrayBuffer(44));
  data.setUint32(0, 0x52494646); // RIFF
  data.setUint32(4, bytes + 36, true);
  data.setUint32(8, 0x57415645); // WAVE
  data.setUint32(12, 0x666d7420); // fmt
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  data.setUint32(36, 0x64617461); // data
  data.setUint32(40, bytes, true);
  return new Uint8Array(data.buffer);
}

export function wav(samples: Int16Array) {
  if (!samples.length || samples.byteLength + 44 > maxBytes) throw new Error("Invalid recording");
  const audio = new Uint8Array(44 + samples.byteLength);
  audio.set(header(samples.byteLength));
  const pcm = new DataView(audio.buffer, 44);
  samples.forEach((value, i) => pcm.setInt16(i * 2, value, true));
  return audio;
}

export function validRecording(audio: Uint8Array) {
  return audio.length > 44 && audio.length <= maxBytes && audio.length % 2 === 0 &&
    header(audio.length - 44).every((v, i) => audio[i] === v) && audio.subarray(44).some(v => v !== 0);
}

export async function readBounded(body: ReadableStream<Uint8Array> | null, limit: number) {
  if (!body) throw new Error("Empty input");
  const reader = body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) return bytes.slice(0, size);
      if (size + part.value.length > limit) {
        await reader.cancel();
        throw new Error("Input too large");
      }
      bytes.set(part.value, size);
      size += part.value.length;
    }
  } finally { reader.releaseLock(); }
}
