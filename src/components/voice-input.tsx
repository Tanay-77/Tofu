import { useEffect, useRef, useState } from "react";
import { languages, sampleRate, seconds, transcriptResponse, validRecording, wav, type Language } from "@/domain/speech";
import { Button } from "./ui/primitives";

type Attempt = {
  abort: AbortController; stream?: MediaStream; context?: AudioContext;
  node?: AudioWorkletNode; timer?: number; samples: Int16Array; count: number;
};

function release(attempt: Attempt) {
  clearTimeout(attempt.timer);
  if (attempt.node) {
    attempt.node.port.onmessage = null;
    attempt.node.disconnect();
    attempt.node.port.close();
  }
  attempt.stream?.getTracks().forEach(track => track.stop());
  if (attempt.context && attempt.context.state !== "closed") void attempt.context.close().catch(() => {});
}

export function VoiceInput({ simulated, close, accept }: {
  simulated: boolean; close: () => void; accept: (text: string, simulated: boolean) => void;
}) {
  const [language, setLanguage] = useState<Language>("en-IN");
  const [phase, setPhase] = useState<"ready" | "permission" | "recording" | "sending">("ready");
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const current = useRef<Attempt | null>(null);

  function cancel() {
    const active = current.current;
    current.current = null;
    if (active) {
      active.samples.fill(0);
      active.abort.abort();
      release(active);
    }
  }
  useEffect(() => {
    function leave() {
      cancel();
      setPhase("ready");
    }
    window.addEventListener("pagehide", leave);
    window.addEventListener("popstate", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("popstate", leave);
      cancel();
    };
  }, []);

  function fail(message: string) {
    cancel();
    setError(message);
    setPhase("ready");
  }

  async function stop(attempt: Attempt) {
    if (current.current !== attempt) return;
    release(attempt);
    if (!attempt.count) return fail("No audio captured. Try again or type your request.");
    const audio = wav(attempt.samples.subarray(0, attempt.count));
    attempt.samples.fill(0);
    if (!validRecording(audio)) return fail("No sound detected. Try again or type your request.");
    setPhase("sending");
    try {
      const response = await fetch("/api/speech", {
        method:"POST", body:audio, headers: {
          "Content-Type":"audio/wav", "X-Spoken-Language":language,
          "X-Transcription": simulated ? "mock" : "live",
        },
        signal: AbortSignal.any([attempt.abort.signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok) throw new Error();
      const result = transcriptResponse.parse(await response.json());
      if (current.current !== attempt) return;
      current.current = null;
      accept(result.transcript, result.simulated);
    } catch {
      if (current.current === attempt) fail("Transcription unavailable. Try again or type your request.");
    }
  }

  async function start() {
    if (current.current) return;
    setError("");
    setElapsed(0);
    setLevel(0);
    setPhase("permission");
    const attempt: Attempt = { abort: new AbortController(), samples: new Int16Array(sampleRate * seconds), count: 0 };
    current.current = attempt;
    try {
      const context = attempt.context = new AudioContext({ sampleRate });
      if (context.sampleRate !== sampleRate || !context.audioWorklet) throw new Error();
      await context.resume();
      if (current.current !== attempt) return;
      await context.audioWorklet.addModule("/voice-capture.js");
      if (current.current !== attempt) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (current.current !== attempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      attempt.stream = stream;
      const source = context.createMediaStreamSource(stream);
      const node = attempt.node = new AudioWorkletNode(context, "voice-capture", {
        channelCount: 1, channelCountMode: "explicit",
      });
      node.onprocessorerror = () => {
        if (current.current === attempt) fail("Recording stopped. Try typing instead.");
      };
      stream.getAudioTracks().forEach(track => track.addEventListener("ended", () => {
        if (current.current === attempt) fail("Microphone disconnected. Try typing instead.");
      }));
      node.port.onmessage = ({ data }) => {
        if (current.current !== attempt || !(data instanceof Int16Array)) return;
        const block = data.subarray(0, attempt.samples.length - attempt.count);
        attempt.samples.set(block, attempt.count);
        attempt.count += block.length;
        const rms = Math.sqrt(block.reduce((sum, x) => sum + x*x, 0) / block.length) / 32768;
        setLevel(Math.min(1, rms * 5));
        setElapsed(Math.floor(attempt.count / sampleRate));
        if (attempt.count === attempt.samples.length) void stop(attempt);
      };
      source.connect(node).connect(context.destination);
      setPhase("recording");
      attempt.timer = window.setTimeout(() => void stop(attempt), seconds * 1000);
    } catch (cause) {
      if (current.current === attempt) fail(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Microphone access denied. Cancel to type your request."
        : "Microphone unavailable. Cancel to type your request.");
    }
  }

  return <div className="voice-controls grid gap-3 text-left">
    <p className="eyebrow">{simulated ? "Mock transcription · Fixed sample text" : "Live transcription · Sarvam"}</p>
    <p>{simulated ? "Your recording goes only to this local app." : "Stopping sends the recording to Sarvam for transcription."} Stops automatically at 30 seconds. Cancel to discard.</p>
    {phase === "ready" && <label>Spoken language
      <select value={language} onChange={e => setLanguage(e.target.value as Language)}>
        {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>}
    {phase === "permission" && <p role="status">Waiting for microphone access…</p>}
    {phase === "recording" && <div className="flex flex-wrap items-center gap-3">
      <strong>Recording · 0:{String(elapsed).padStart(2,"0")}</strong>
      <meter aria-label="Microphone level" min={0} max={1} value={level} />
    </div>}
    {phase === "sending" && <p role="status">Transcribing…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {phase === "ready" && <Button className="primary px-4" onClick={start}>Start recording</Button>}
      {phase === "recording" && <Button className="primary px-4" onClick={() => current.current && void stop(current.current)}>Stop and transcribe</Button>}
      <Button className="reset" onClick={() => { cancel(); close(); }}>Cancel</Button>
    </div>
  </div>;
}
