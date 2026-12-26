"use client";

import { useRef, useState } from "react";
import { ArrowUp, CalendarDays, ChevronDown, Dumbbell, Globe2, Mic, ShoppingBag } from "lucide-react";
import { Button, Input } from "./ui/primitives";
import { Dialog } from "./ui/dialog";
import { createPlan, matchScenario, scenarios } from "@/demo/scenarios";
import type { Plan } from "@/domain/task";

const icons = [ShoppingBag, CalendarDays, Dumbbell];

export function Composer({ onSubmit }: { onSubmit: (plan: Plan) => void }) {
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState("English");
  const [unsupported, setUnsupported] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = draft.trim();

  return (
    <div className="composer-area">
      <form className="composer" onSubmit={event => {
        event.preventDefault();
        const scenario = matchScenario(request);
        if (scenario) onSubmit(createPlan(scenario, request, language));
        else setUnsupported(true);
      }}>
        <Input ref={input} aria-label="Your request" rows={3} value={draft}
          placeholder="What would you like me to call about?"
          onChange={event => setDraft(event.target.value)} />
        <div className="flex items-center justify-between gap-2">
          <label className="language">
            <Globe2 size={18} aria-hidden />
            <select aria-label="Preferred call language" value={language}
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
            <Button key={id} onClick={() => { setDraft(request); input.current?.focus(); }}>
              <Icon size={17} color={["#bb560c", "#167857", "#2865cd"][index]} aria-hidden />{label}
            </Button>
          );
        })}
      </div>
      <p className="note" id="demo-note">Simulated calls only. Voice input is unavailable in this demo.</p>
      {unsupported && (
        <Dialog title="Choose a sample" onClose={() => setUnsupported(false)}>
          <p className="mb-3">There’s no matching scenario for this request. Pick a sample to replace your text or close to keep editing.</p>
          {scenarios.map(sample => (
            <Button key={sample.id} className="sample" onClick={() => {
              setDraft(sample.request);
              setUnsupported(false);
              input.current?.focus();
            }}>{sample.request}</Button>
          ))}
        </Dialog>
      )}
    </div>
  );
}
