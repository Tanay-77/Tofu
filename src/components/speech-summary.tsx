import { useEffect, useRef, useState } from "react";
import { capabilities, languages, type Language } from "@/domain/speech";
import { Button } from "./ui/primitives";

export function useSpeech() {
  const [available, setAvailable] = useState({ transcription:false, simulatedTranscript:false, synthesis:false });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/speech", { signal:controller.signal, cache:"no-store" })
      .then(async response => {
        if (response.ok) setAvailable(capabilities.parse(await response.json()));
      }).catch(() => {});
    return () => controller.abort();
  }, []);
  return available;
}

function summary(language: Language, count: number, best?: string) {
  if (language === "hi-IN") return "यह सिमुलेशन है। जवाब मिले: " + count + "। " +
    (best ? "पूरे जवाबों में सबसे कम कुल कीमत " + best + " ने बताई।" : "अभी किसी विकल्प की पुष्टि नहीं हुई है।");
  if (language === "mr-IN") return "हे सिम्युलेशन आहे. मिळालेली उत्तरे: " + count + ". " +
    (best ? "पूर्ण उत्तरांमध्ये सर्वात कमी एकूण किंमत " + best + " यांनी सांगितली." : "अजून कोणत्याही पर्यायाची खात्री झालेली नाही.");
  return "Simulation. " + count + (count === 1 ? " reply. " : " replies. ") +
    (best ? best + " gave the lowest confirmed total among complete replies." : "No option has been confirmed yet.");
}

export function usePlayback(text:string, language:Language) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);

  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
  }
  useEffect(() => {
    window.addEventListener("pagehide", stop);
    window.addEventListener("popstate", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("popstate", stop);
      active.current?.abort();
      active.current = null;
    };
  }, [text, language]);

  async function play() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/speech", {
        method:"POST", headers:{ "Content-Type":"application/json" },
        body: JSON.stringify({ text, language, approved:true }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      });
      if (!response.ok || response.headers.get("content-type") !== "audio/wav") throw new Error();
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const player = new Audio();
      const url = URL.createObjectURL(blob);
      controller.signal.addEventListener("abort", () => {
        player.onended = player.onerror = null;
        player.pause();
        player.removeAttribute("src");
        player.load();
        URL.revokeObjectURL(url);
      }, { once:true });
      player.onended = stop;
      player.onerror = () => { stop(); setFailed(true); };
      player.src = url;
      await player.play();
    } catch {
      if (!controller.signal.aborted) { stop(); setFailed(true); }
    }
  }

  return {busy,failed,play,stop};
}

export function SpeechSummary({ count, best, preferred }: { count: number; best?: string; preferred?: string }) {
  const { synthesis } = useSpeech();
  const [language, setLanguage] = useState<Language>(
    /marathi|मराठी|mr-IN/i.test(preferred ?? "") ? "mr-IN" : /hindi|हिन्दी|हिंदी|hi-IN/i.test(preferred ?? "") ? "hi-IN" : "en-IN");
  const [approved, setApproved] = useState("");
  const text = summary(language, count, best);
  const { busy, failed, play, stop } = usePlayback(text,language);
  function listen() {
    if (!synthesis || approved !== text) return;
    setApproved("");
    void play();
  }

  return <div className="voice-controls grid gap-2">
    <label>Summary language
      <select value={language} disabled={busy} onChange={event => {
        setApproved("");
        setLanguage(event.target.value as Language);
      }}>
        {Object.entries(languages).map(([code,label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
    <p lang={language}>{text}</p>
    {synthesis && (busy ? <Button className="reset" onClick={stop}>Stop playback</Button> : <>
      <label><input type="checkbox" checked={approved === text}
        onChange={event => setApproved(event.target.checked ? text : "")} /> Send only this summary to Sarvam for speech</label>
      <Button className="reset" disabled={approved !== text} onClick={listen}>Listen to summary</Button>
    </>)}
    {failed && <p role="alert">Audio unavailable. The summary is still here to read.</p>}
  </div>;
}
