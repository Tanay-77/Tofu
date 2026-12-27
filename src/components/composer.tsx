"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, CalendarDays, ChevronDown, Dumbbell, Globe2, Mic, ShoppingBag } from "lucide-react";
import { VoiceInput } from "./voice-input";
import { useSpeech } from "./speech-summary";
import { Button, Input } from "./ui/primitives";
import type { Start } from "./planner";
import { createPlan, matchScenario, scenarios } from "@/demo/scenarios";
import type { Plan } from "@/domain/task";

const icons = [ShoppingBag, CalendarDays, Dumbbell];

export function Composer({ onSubmit, onPlan, external }: { external: boolean; onPlan: (start: Start) => void; onSubmit: (plan: Plan) => void }) {
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState<NonNullable<Start["businessLanguage"]>>("English");
  const [sample, setSample] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const request = draft.trim();
  const speech = useSpeech();
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState<"live" | "mock">();
  useLayoutEffect(() => {
    const field = input.current;
    if (!transcript || !field || CSS.supports("field-sizing", "content")) return;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + "px";
    return () => { field.style.height = ""; };
  }, [draft, transcript]);
  const blocked = recording || !request || request.length > 500;

  return (
    <div className="composer-area">
      <form className="composer" onSubmit={event => {
        event.preventDefault();
        if (blocked) return;
        const scenario = matchScenario(request);
        if (scenario && sample === request) onSubmit(createPlan(scenario, request, language));
        else onPlan({ type: "start", text: request, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, responseLanguage: "English", businessLanguage: language });
      }}>
        {transcript && <p className="eyebrow text-left">{transcript === "live" ? "Live transcript" : "Sample transcript"} · Check every word and number before continuing.</p>}
        <Input ref={input} aria-label="Your request" disabled={recording} rows={3} maxLength={transcript ? undefined : 500} value={draft}
          placeholder="What would you like me to call about?"
          onChange={event => { setDraft(event.target.value); setSample(""); }} />
        {request.length > 500 && <p role="alert">Shorten the request to 500 characters before continuing. Your full text is shown above.</p>}
        {recording && <VoiceInput simulated={speech.simulatedTranscript}
          close={() => { setRecording(false); requestAnimationFrame(() => input.current?.focus()); }}
          accept={(text, mock) => {
            setTranscript(mock ? "mock" : "live");
            setDraft(previous => previous.trim() ? previous + " " + text : text);
            setRecording(false);
            setSample("");
            requestAnimationFrame(() => input.current?.focus());
          }} />}
        <div className="flex items-center justify-between gap-2">
          <label className="language">
            <Globe2 size={18} aria-hidden />
            <select aria-label="Business conversation language" title="Business conversation language" value={language}
              onChange={event => setLanguage(event.target.value as typeof language)}>
              <option>English</option>
              <option lang="hi">हिन्दी</option>
              <option lang="mr">मराठी</option>
            </select>
            <ChevronDown size={16} aria-hidden />
          </label>
          <div className="flex items-center gap-3">
            <Button className="mic" disabled={!speech.transcription || recording} onClick={() => setRecording(true)} aria-label="Microphone" aria-describedby="demo-note">
              <Mic size={21} />
            </Button>
            <Button className="send" type="submit" disabled={blocked}
              aria-label="Continue with request" title={request ? "Clarify your request" : "Type a request first"}>
              <ArrowUp size={25} strokeWidth={2.4} />
            </Button>
          </div>
        </div>
      </form>
      <div className="examples" role="group" aria-label="Example requests">
        {scenarios.map(({ id, label, request }, index) => {
          const Icon = icons[index];
          return (
            <Button key={id} disabled={recording} onClick={() => { setTranscript(undefined); setDraft(request); setSample(request); input.current?.focus(); }}>
              <Icon size={17} color={["#bb560c", "#167857", "#2865cd"][index]} aria-hidden />{label}
            </Button>
          );
        })}
      </div>
      <p className="note" id="demo-note">Samples use simulated calls · The language menu sets the business conversation.</p>
      <p className="note">{speech.transcription ? speech.simulatedTranscript ? "Mock transcription · Fixed sample text" : "Live transcription available · Sarvam" : "Voice input unavailable. You can type instead."}</p>
      <p className="note">{external ? "Sarvam receives your request and each new answer. Leave out private details." : "Type a request to plan an enquiry or pick a sample to simulate."}</p>
    </div>
  );
}
