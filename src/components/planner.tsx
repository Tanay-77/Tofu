import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { briefSchema, commandSchema, enquirySchema, followUpSchema, spokenReplySchema, prompts, type Brief, type Enquiry } from "@/domain/enquiry";
import { fixture } from "@/domain/fixture-planner";
import { PlanningUnavailable } from "@/domain/planning-error";
import type { VoiceSession } from "@/domain/voice-turn";
import { VoiceConversation } from "./voice-conversation";
import { ContactReview } from "./contact-review";
import { Button } from "./ui/primitives";

type Command = z.infer<typeof commandSchema>;
export type Start = Extract<Command, { type: "start" }>;

async function submitData(command: Command, signal?:AbortSignal):Promise<unknown> {
  const response = await fetch("/api/plan", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command), signal,
  }).catch(()=>{throw new PlanningUnavailable(signal?.aborted ? "timeout" : "connection");});
  if (response.status===503 || response.status===504 || response.status===429)
    throw PlanningUnavailable.fromResponse(await response.json().catch(()=>null),response.status);
  if (!response.ok) throw new Error();
  return response.json();
}

export async function submit(command: Command, signal?:AbortSignal) {
  return enquirySchema.parse(await submitData(command,signal));
}

export async function submitVoice(command:Command,signal:AbortSignal) {
  const data=await submitData(command,signal);
  if (data && typeof data==="object" && "question" in data) return followUpSchema.parse(data);
  if (data && typeof data==="object" && "speech" in data) return spokenReplySchema.parse(data);
  return enquirySchema.parse(data);
}

const labels = {
  product: ["model", "Exact model"], housing: ["meals", "Meals"],
  gym: ["membership", "Membership length"], court: ["duration", "Court duration"],
  general: ["service", "Service or place"],
};
const intents = { price: "Compare prices", details: "Check details", availability: "Check availability" };

function Editor({ start, plan, save, busy }: {
  start: Start; plan?: Enquiry; save: (cmd: Command) => void; busy: boolean;
}) {
  // A failed first turn can suggest editable fields from the user's own text only.
  // No unverified provider data enters the editor or a review.
  const [hint] = useState(() => !plan ? fixture(start.text) : null);
  const facts = plan?.facts ?? hint?.facts;
  const [category, setCategory] = useState<Brief["facts"]["category"]>(facts?.category ?? "general");
  const [invalid, setInvalid] = useState(false);
  const [key, title] = labels[category];
  const window = plan?.timeWindow;
  return (
    <form className="panel enquiry" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const get = (name: string) => String(data.get(name) ?? "").trim() || null;
      const lines = (name: string) => get(name)?.split("\n").filter(s => s.trim()) ?? [];
      const from = get("from"), until = get("until");
      const result = briefSchema.safeParse({
        originalRequest: start.text, businessLanguage: get("business"), sourceLanguage: get("source"), responseLanguage: get("language"),
        intent: get("intent"), area: get("area"), timezone: get("zone"), date: get("date"),
        subject: get("subject"), facts: { category, [key]: category === "general" ? get("subject") : get(key) },
        timeWindow: from || until ? { from, until, relation: from && until ? "between" :
          until ? "before" : get("relation") } : null,
        mandatory: lines("mandatory"), preferences: lines("preferences"),
        maximumContacts: Number(get("limit")), allowedActions: ["enquiry"],
        needsDate: data.has("needsDate"), needsTime: data.has("needsTime"),
      });
      setInvalid(!result.success);
      if (result.success) save({ type: "edit", brief: result.data });
    }}>
      <h2>Edit details</h2>
      <label>Looking for<input name="subject" required defaultValue={plan?.subject ?? hint?.subject ?? ""} /></label>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value as typeof category)}>
        {Object.keys(labels).map(k => <option key={k}>{k}</option>)}
      </select></label>
      {category !== "general" && <label key={key}>{title}<input name={key}
        defaultValue={facts?.category === category ? Object.values(facts)[1] ?? "" : ""} /></label>}
      <label>Goal<select name="intent" defaultValue={plan?.intent ?? hint?.intent ?? "details"}>
        {Object.entries(intents).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
      </select></label>
      <label>City or area<input name="area" defaultValue={plan?.area ?? hint?.area ?? ""} /></label>
      <details open={!!(plan?.needsDate || plan?.needsTime || plan?.date || window || hint?.day || hint?.time || hint?.slot)}>
        <summary>Timing, languages and other details</summary>
        <div className="mt-3 grid gap-3">
          <label>Time zone<input name="zone" required defaultValue={plan?.timezone ?? start.timezone} /></label>
          <label>Date<input type="date" name="date" defaultValue={plan?.date ?? ""} /></label>
          <label><input type="checkbox" name="needsDate" defaultChecked={plan?.needsDate} /> Date matters</label>
          <label>Start<select name="relation" defaultValue={window?.relation === "after" ? "after" : "at"}>
            <option value="at">At</option><option value="after">After</option>
          </select><input type="time" name="from" defaultValue={window?.from ?? ""} /></label>
          <label>Before<input type="time" name="until" defaultValue={window?.until ?? ""} /></label>
          <label><input type="checkbox" name="needsTime" defaultChecked={plan?.needsTime} /> Time matters</label>
          <label>Must have, one per line<textarea name="mandatory" defaultValue={(plan?.mandatory ?? hint?.mandatory)?.join("\n")} /></label>
          <label>Nice to have, one per line<textarea name="preferences" defaultValue={(plan?.preferences ?? hint?.preferences)?.join("\n")} /></label>
          <label>Request language<input name="source" required defaultValue={plan?.sourceLanguage ?? hint?.sourceLanguage ?? "Unknown"} /></label>
          <label>Business conversation language<select name="business" defaultValue={plan?.businessLanguage ?? start.businessLanguage}>
            <option>English</option><option>हिन्दी</option><option>मराठी</option>
          </select></label>
          <label>Summary language<input name="language" required defaultValue={plan?.responseLanguage ?? hint?.responseLanguage ?? start.responseLanguage} /></label>
          <label>Maximum places<input type="number" min="1" max="10" name="limit" required defaultValue={plan?.maximumContacts ?? hint?.maximumContacts ?? 3} /></label>
        </div>
      </details>
      {invalid && <p role="alert">Check the time zone, start and end times, and length of each detail.</p>}
      <Button className="primary" type="submit" disabled={busy}>Save details</Button>
    </form>
  );
}

export function Planner({ start, reset, browserDemo, session, confirmed }: { confirmed?:Enquiry; session?:VoiceSession; start: Start; reset: () => void; browserDemo:boolean }) {
  const [plan, setPlan] = useState<Enquiry | undefined>(confirmed);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(!confirmed);
  const [editing, setEditing] = useState(false);
  const [reviewing, setReviewing] = useState(!!confirmed);
  const [failed, setFailed] = useState("");
  const started = useRef(!!confirmed);
  async function run(cmd: Command) {
    setBusy(true);
    try {
      const next = await submit(cmd);
      setPlan(next);
      setEditing(false);
      setFailed("");
      if (cmd.type === "answer") setAnswer("");
      window.scrollTo(0,0);
    } catch (error) {
      setFailed(error instanceof PlanningUnavailable ? error.message : cmd.type!=="start" ?
        "I couldn’t verify the update. Your previous details are here." :
        "I couldn’t verify the plan. Check the suggestions from local rules before saving.");
      setEditing(true);
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void run(start);
    }
  }, [start]);
  if (reviewing && plan) return <ContactReview voiceLanguage={session?.language} key={String(browserDemo)} browserDemo={browserDemo} plan={plan} back={area => {
    setPlan({ ...plan, area });
    setReviewing(false);
  }} />;
  if (session && !editing) {
    if (busy || !plan) return <p role="status">Checking details…</p>;
    return <VoiceConversation plan={plan} session={session} reset={reset}
      edit={()=>setEditing(true)} review={()=>setReviewing(true)}
      answer={text=>{setAnswer(text);void run({type:"answer",previous:plan,text});}} />;
  }
  const time = plan?.timeWindow;
  return <section className="journey">
    <div className="flex items-center justify-between">
      <h1>Your enquiry</h1>
      <Button className="reset" onClick={reset}>Start over</Button>
    </div>
    <div className="workspace">
      <section className="panel enquiry">
        <p className="eyebrow">Planning only · No calls or bookings at this step</p>
        <p className="bubble">{start.text}</p>
        {busy && <p role="status">Checking details…</p>}
        {failed && <p role="alert">{failed}</p>}
        {plan && !editing && <form className="grid gap-3" onSubmit={e => {
          e.preventDefault();
          void run({ type: "answer", previous: plan, text: answer });
        }}>
          <label aria-live="polite">{plan.clarification ?? prompts[plan.missingFields[0]] ?? "Anything to change?"}
            <input maxLength={500} disabled={busy} value={answer} onChange={e => setAnswer(e.target.value)} />
          </label>
          <Button className="primary" type="submit" disabled={busy || !answer.trim()}>Update plan</Button>
        </form>}
        {editing && answer && <p>Last answer · {answer}</p>}
      </section>
      {editing ? <Editor start={start} plan={plan} save={run} busy={busy} /> : plan && <section className="panel">
        <p className="eyebrow">Plan · {{fixture:"Demo rules",manual:"Edited by you",sarvam:"Sarvam"}[plan.provider]}</p>
        <h2>{intents[plan.intent]} · {plan.subject ?? "Service to confirm"}</h2>
        <p>{plan.area ?? "Area to confirm"} · Up to {plan.maximumContacts} places</p>
        <p>{plan.date} {time && [time.relation, time.from, time.relation === "between" && "and", time.until].filter(Boolean).join(" ")} · {plan.timezone}</p>
        <p>Request in {plan.sourceLanguage} · Business conversation in {plan.businessLanguage ?? "English"} · Summary in {plan.responseLanguage}</p>
        {plan.facts.category !== "general" && <p>{labels[plan.facts.category][1]} · {Object.values(plan.facts)[1] ?? "Unspecified"}</p>}
        <p>Must have · {plan.mandatory.join(", ") || "None listed"}</p>
        <p>Nice to have · {plan.preferences.join(", ") || "None listed"}</p>
        <Button className="edit" disabled={busy} onClick={() => setEditing(true)}>Edit details</Button>
        {!plan.missingFields.length && <Button className="primary" disabled={busy || !!answer.trim()}
          onClick={() => setReviewing(true)}>Review contacts</Button>}
        <details><summary>Questions for businesses</summary>{plan.questions.map(q => <p key={q}>{q}</p>)}</details>
      </section>}
    </div>
  </section>;
}
