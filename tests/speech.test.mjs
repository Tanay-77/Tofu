import { test } from "node:test";
import assert from "node:assert/strict";
import { speechConfig, speechProvider } from "../src/server/providers/speech.ts";
import { validRecording, wav, maxBytes } from "../src/domain/speech.ts";

const env = { NODE_ENV:"production", TOFU_SPEECH:"sarvam", SARVAM_API_KEY:"placeholder" };
const config = speechConfig(env);
const signal = new AbortController().signal;
const bytes = wav(new Int16Array([200, -400, 50]));

test("missing credentials, preview and dev fail closed", () => {
  for (const override of [{ SARVAM_API_KEY:" " }, { NODE_ENV:"development" }, { CI:"1" },
    { VERCEL_ENV:"preview" }, { TOFU_SPEECH:"other" }]) {
    assert.deepEqual(speechConfig({ ...env, ...override }).capabilities,
      { transcription:false, synthesis:false, simulatedTranscript:false });
  }
});
test("incorrect model identifiers independently disable their features", async () => {
  for (const key of ["SARVAM_TTS_MODEL", "SARVAM_STT_MODEL"]) {
    const invalid = speechConfig({ ...env, [key]:"wrong" });
    assert.equal(invalid.capabilities.transcription, key === "SARVAM_TTS_MODEL");
    assert.equal(invalid.capabilities.synthesis, key === "SARVAM_STT_MODEL");
    let requests = 0;
    const service = speechProvider(invalid, () => { requests++; throw new Error(); });
    await assert.rejects(key === "SARVAM_TTS_MODEL" ? service.synthesize("summary", "en-IN", signal) :
      service.transcribe(bytes, "hi-IN", signal));
    assert.equal(requests, 0);
  }
});
test("Saaras receives multipart audio and preserves mixed text exactly", async () => {
  const transcript = "कल Epson L3250, ₹12,500 में check करा";
  const service = speechProvider(config, async (url, init) => {
    assert.equal(url, "https://api.sarvam.ai/speech-to-text");
    assert.equal(init.headers["api-subscription-key"], "placeholder");
    assert.equal(init.body.get("language_code"), "mr-IN");
    assert.equal(init.body.get("mode"), "codemix");
    assert.equal(init.body.get("model"), "saaras:v4");
    assert.equal(init.body.get("file").type, "audio/wav");
    return Response.json({ transcript });
  });
  assert.equal(await service.transcribe(bytes, "mr-IN", signal), transcript);
});
test("Bulbul receives only the summary and synthesis settings", async () => {
  const service = speechProvider(config, async (url, init) => {
    assert.equal(url, "https://api.sarvam.ai/text-to-speech");
    assert.deepEqual(JSON.parse(init.body), {
      text:"सारांश", language_code:"hi-IN", model:"bulbul:v3", speaker:"shubh",
      speech_sample_rate:16000, output_audio_codec:"wav",
    });
    return Response.json({ audios:[Buffer.from(bytes).toString("base64")] });
  });
  assert.deepEqual(await service.synthesize("सारांश", "hi-IN", signal), bytes);
});
test("provider timeouts abort both operations", async () => {
  const service = speechProvider(config, (_, init) => new Promise((_, reject) => {
    const guard = setTimeout(() => reject(new Error("no cancellation")), 500);
    init.signal.addEventListener("abort", () => {
      clearTimeout(guard);
      reject(init.signal.reason);
    });
  }), 5);
  await assert.rejects(service.transcribe(bytes, "en-IN", signal), { name:"TimeoutError" });
  await assert.rejects(service.synthesize("summary", "en-IN", signal), { name:"TimeoutError" });
});
test("empty and malformed provider responses cannot masquerade as success", async () => {
  const service = speechProvider(config, async () => Response.json({ transcript:" ", audios:["bad"] }));
  await assert.rejects(service.transcribe(bytes, "en-IN", signal));
  await assert.rejects(service.synthesize("summary", "hi-IN", signal));
});
test("strict WAV bounds reject empty, silent, spoofed and overlong recordings", () => {
  assert.throws(() => wav(new Int16Array(0)));
  assert.equal(validRecording(wav(new Int16Array(100))), false);
  assert.equal(validRecording(new Uint8Array(maxBytes+2)), false);
  assert.equal(validRecording(wav(new Int16Array(480000).fill(100))), true);
  const wrongRate = bytes.slice();
  wrongRate[24]++;
  assert.equal(validRecording(wrongRate), false);
  assert.equal(validRecording(bytes.slice(0,46)), false);
});
