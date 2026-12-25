"use client";

import { useRef, useState } from "react";
import { ArrowUp, BedDouble, CalendarDays, ChevronDown, Dumbbell, Globe2, Mic, ShoppingBag } from "lucide-react";
import { Button, EmptyState, Input, ResultCard } from "./ui/primitives";
import { Dialog } from "./ui/dialog";

const examples = [
  { label: "Find a stay", icon: BedDouble, color: "#7343df", text: "Find a furnished room nearby with meals included." },
  { label: "Check stock", icon: ShoppingBag, color: "#bb560c", text: "Check which nearby shops have the Epson L3250 in stock." },
  { label: "Book a court", icon: CalendarDays, color: "#167857", text: "Find a badminton court available tomorrow at 7 PM." },
  { label: "Explore gyms", icon: Dumbbell, color: "#2865cd", text: "Find a gym near me that opens before 6 AM." },
];

export function Composer() {
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState("English");
  const [preview, setPreview] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = draft.trim();

  return (
    <div className="composer-area">
      <form className="composer" onSubmit={event => {
        event.preventDefault();
        if (request) setPreview(true);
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
              aria-label="Send to preview" title={request ? "Preview your request" : "Type a request first"}>
              <ArrowUp size={25} strokeWidth={2.4} />
            </Button>
          </div>
        </div>
      </form>
      <div className="examples" role="group" aria-label="Example requests">
        {examples.map(({label, icon: Icon, color, text}) => (
          <Button key={label} onClick={() => { setDraft(text); input.current?.focus(); }}>
            <Icon size={17} color={color} aria-hidden />{label}
          </Button>
        ))}
      </div>
      <p className="note" id="demo-note">Preview only. Voice input and calls are unavailable in this demo.</p>
      {preview && (
        <Dialog title="Request preview" onClose={() => setPreview(false)}>
          <ResultCard title={`Call language · ${language}`}>
            <p dir="auto" className="whitespace-pre-wrap">{request}</p>
          </ResultCard>
          <EmptyState title="No calls made">This demo only previews your draft.</EmptyState>
        </Dialog>
      )}
    </div>
  );
}
