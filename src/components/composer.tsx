"use client";

import { useRef, useState } from "react";
import { ArrowUp, CalendarDays, ChevronDown, Dumbbell, Globe2, Mic, ShoppingBag } from "lucide-react";
import { Button, Input } from "./ui/primitives";
import type { Start } from "./planner";
import { createPlan, matchScenario, scenarios } from "@/demo/scenarios";
import type { Plan } from "@/domain/task";

const icons = [ShoppingBag, CalendarDays, Dumbbell];

export function Composer({ onSubmit, onPlan, external }: { external: boolean; onPlan: (start: Start) => void; onSubmit: (plan: Plan) => void }) {
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState("English");
  const [sample, setSample] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const request = draft.trim();

  return (
    <div className="composer-area">
      <form className="composer" onSubmit={event => {
        event.preventDefault();
        const scenario = matchScenario(request);
        if (scenario && sample === request) onSubmit(createPlan(scenario, request, language));
        else onPlan({ type: "start", text: request, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, responseLanguage: language });
      }}>
        <Input ref={input} aria-label="Your request" rows={3} maxLength={500} value={draft}
          placeholder="What would you like me to call about?"
          onChange={event => { setDraft(event.target.value); setSample(""); }} />
        <div className="flex items-center justify-between gap-2">
          <label className="language">
            <Globe2 size={18} aria-hidden />
            <select aria-label="Preferred response language" value={language}
              onChange={event => setLanguage(event.target.value)}>
              <option>English</option>
              <option lang="hi">हिन्दी</option>
              <option lang="mr">मराठी</option>
            </select>
            <ChevronDown size={16} aria-hidden />
          </label>
          <div className="flex items-center gap-3">
            <Button className="mic" disabled aria-label="Microphone" aria-describedby="demo-note">
              <Mic size={21} />
            </Button>
            <Button className="send" type="submit" disabled={!request}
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
            <Button key={id} onClick={() => { setDraft(request); setSample(request); input.current?.focus(); }}>
              <Icon size={17} color={["#bb560c", "#167857", "#2865cd"][index]} aria-hidden />{label}
            </Button>
          );
        })}
      </div>
      <p className="note" id="demo-note">Simulated calls only. Voice input is unavailable in this demo.</p>
      <p className="note">{external ? "Sarvam receives your request and each new answer. Leave out private details." : "Type a request to plan an enquiry or pick a sample to simulate."}</p>
    </div>
  );
}
