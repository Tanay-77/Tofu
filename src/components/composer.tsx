"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, CalendarDays, ChevronDown, Dumbbell, Globe2, Keyboard, Mic, ShoppingBag, Square, X } from "lucide-react";
import { languages, type Language } from "@/domain/speech";
import type { Enquiry } from "@/domain/enquiry";
import { LiveTalk } from "./live-talk";
import type { VoiceSession } from "@/domain/voice-turn";
import { Dialog } from "./ui/dialog";
import { useVoiceInput } from "./voice-input";
import { useSpeech } from "./speech-summary";
import { Button, Input } from "./ui/primitives";
import type { Start } from "./planner";
import { createPlan, matchScenario, scenarios } from "@/demo/scenarios";
import type { Plan } from "@/domain/task";

const icons = [ShoppingBag, CalendarDays, Dumbbell];

export function Composer({ onSubmit, onPlan, external, realtime }: { realtime:boolean; external: boolean; onPlan: (start: Start, session?: VoiceSession, plan?:Enquiry) => void; onSubmit: (plan: Plan) => void }) {
  const [draft, setDraft] = useState("");
  const [typing,setTyping] = useState(false);
  const [language, setLanguage] = useState<NonNullable<Start["businessLanguage"]>>("English");
  const [sample, setSample] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const request = draft.trim();
  const speech = useSpeech();
  const [spoken, setSpoken] = useState<Language>("en-IN");
  const [customCallLanguage,setCustomCallLanguage] = useState(false);
  const [settings, setSettings] = useState(false);
  const [transcript, setTranscript] = useState<"live" | "mock">();
  const voice = useVoiceInput({
    simulated: speech.simulatedTranscript,
    language: spoken,
    accept(text, mock) {
      setTranscript(mock ? "mock" : "live");
      setDraft(previous => previous.trim() ? previous + " " + text : text);
      setSample("");
      requestAnimationFrame(() => input.current?.focus());
    },
  });
  const conversation = transcript === "live";
  const recording = voice.phase !== "ready";
  const listening = voice.phase === "recording";
  useLayoutEffect(() => {
    const field = input.current;
    if (!transcript || !field || CSS.supports("field-sizing", "content")) return;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + "px";
    return () => { field.style.height = ""; };
  }, [draft, transcript]);
  const blocked = recording || !request || request.length > 500;
  const voiceAvailable = realtime || speech.transcription;
  const showVoice = voiceAvailable && !typing && !recording;
  function typeInstead() {
    setTyping(true);
    requestAnimationFrame(()=>input.current?.focus());
  }

  return (
    <div className="composer-area">
      {showVoice ? <div className="voice-start">
        {realtime ? <LiveTalk language={spoken} businessLanguage={language} external={external}
          onReview={(start,plan)=>onPlan(start,{language:spoken,readAloud:false},plan)}
          saveDraft={text=>{setDraft(text);setSample("");setTranscript("live");}} /> :
          <p role="status">Two-way voice is unavailable. Operators can check LiveKit in Setup.</p>}
        <div className="voice-options">
          <Button aria-label="Language settings" aria-haspopup="dialog" onClick={()=>setSettings(true)}>
            <Globe2 size={17}/>{realtime ? "Auto language" : languages[spoken]}<ChevronDown size={15}/>
          </Button>
          <Button onClick={typeInstead}><Keyboard size={19}/>{draft ? "Open draft" : "Type instead"}</Button>
        </div>
        {!realtime && <p className="note">{speech.simulatedTranscript ? "Fixed sample transcript" :
          "Sarvam transcribes on stop · 30 seconds max"}</p>}
      </div> : <>
      <form className="composer" onSubmit={event => {
        event.preventDefault();
        if (blocked) return;
        const scenario = matchScenario(request);
        if (scenario && sample === request) onSubmit(createPlan(scenario, request, language));
        else onPlan({ type: "start", text: request, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, responseLanguage: "English", businessLanguage: language },
          conversation ? { language:spoken, readAloud:speech.synthesis } : undefined);
      }}>
        {transcript && <p className="eyebrow text-left">{conversation ? speech.synthesis ? "Live transcript · Send to hear Tofu’s replies via Sarvam" : "Live transcript" : "Sample transcript"}</p>}
        <Input ref={input} aria-label="Your request" disabled={recording} rows={3} maxLength={transcript ? undefined : 500} value={draft}
          placeholder="What would you like me to call about?"
          onFocus={()=>setTyping(true)}
          onChange={event => { setDraft(event.target.value); setSample(""); voice.clearError(); }} />
        {request.length > 500 && <p role="alert">Shorten the request to 500 characters before continuing. Your full text is shown above.</p>}
        {voice.error && <p className="mb-2 text-left text-sm text-red-800" role="alert">{voice.error}</p>}
        <div className="flex items-center justify-between gap-2">
          {listening ? <div className="recording-line">
            <span className="sr-only">Recording</span>
            <span>0:{String(voice.elapsed).padStart(2,"0")}</span>
            <meter aria-label="Microphone level" min={0} max={1} value={voice.level} />
          </div> : recording ? <span className="text-sm text-muted" role="status">
            {voice.phase === "permission" ? "Allow microphone" : "Transcribing…"}
          </span> : <Button className="language" aria-label="Language settings" aria-haspopup="dialog"
            onClick={() => setSettings(true)}>
            <Globe2 size={18} aria-hidden />{language}<ChevronDown size={16} aria-hidden />
          </Button>}
          <div className="flex shrink-0 items-center gap-3">
            <Button className={listening ? "mic stop" : "mic"}
              disabled={!speech.transcription || (recording && !listening)}
              onClick={listening ? voice.stop : voice.start}
              aria-label={listening ? "Stop and transcribe" : "Microphone"} aria-describedby="voice-note"
              title={listening ? "Stop and transcribe" : "Start recording"}>
              {listening ? <Square size={16} fill="currentColor" /> : <Mic size={21} />}
            </Button>
            {recording ? <Button key="cancel" className="w-12" aria-label="Cancel recording" title="Cancel recording"
              onClick={() => { voice.cancel(); requestAnimationFrame(() => input.current?.focus()); }}>
              <X size={22} />
            </Button> : <Button key="submit" className="send" type="submit" disabled={blocked}
              aria-label="Continue with request" title={request ? "Clarify your request" : "Type a request first"}>
              <ArrowUp size={25} strokeWidth={2.4} />
            </Button>}
          </div>
        </div>
      </form>
      {voiceAvailable && !recording && <Button className="voice-return" onClick={()=>setTyping(false)}>
        <Mic size={17}/>Back to voice</Button>}
      </>}
      {settings && <Dialog title="Languages" onClose={() => setSettings(false)}>
        <div className="grid gap-3 text-left">
          {realtime && <p className="text-sm text-muted">Live replies follow your speech in English, Hindi, Marathi, Bengali, Gujarati, Kannada, Malayalam, Odia, Punjabi, Tamil and Telugu.</p>}
          {(speech.transcription || realtime) && <label className="language-option">{realtime ? "Greeting & dictation" : "I speak"}
            <select aria-label="Spoken language" value={spoken} onChange={e => {
                const next = e.target.value as Language;
                setSpoken(next);
                if (!customCallLanguage) setLanguage(languages[next]);
              }}>
              {Object.entries(languages).map(([code,label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>}
          <label className="language-option">Tofu calls in
            <select aria-label="Business conversation language" value={language}
              onChange={e => { setCustomCallLanguage(true); setLanguage(e.target.value as typeof language); }}>
              {Object.entries(languages).map(([code,label]) => <option key={code}>{label}</option>)}
            </select>
          </label>
          <Button className="primary" onClick={() => setSettings(false)}>Done</Button>
        </div>
      </Dialog>}
      {!showVoice && <><div className="examples" role="group" aria-label="Example requests">
        {scenarios.map(({ id, label, request }, index) => {
          const Icon = icons[index];
          return (
            <Button key={id} disabled={recording} onClick={() => { voice.clearError(); setTranscript(undefined); setDraft(request); setSample(request); input.current?.focus(); }}>
              <Icon size={17} color={["#bb560c", "#167857", "#2865cd"][index]} aria-hidden />{label}
            </Button>
          );
        })}
      </div>
      <p className="note" id="voice-note">
        {speech.transcription ? speech.simulatedTranscript ? "Mock transcription · Fixed sample text" :
          "Sarvam transcribes on stop (30s max)" : "Voice input unavailable"} · Samples are simulated
        {external && " · Sarvam processes requests"}
      </p></>}
    </div>
  );
}
