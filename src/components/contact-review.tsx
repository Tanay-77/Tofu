import { useEffect, useEffectEvent, useRef, useState } from "react";
import { briefSchema, type Enquiry } from "@/domain/enquiry";
import { reviewView, type ReviewCommand, type ReviewView } from "@/domain/review-contract";
import { SpeechSummary } from "./speech-summary";
import { Button } from "./ui/primitives";

export function ContactReview({ plan, back }: { plan: Enquiry; back: (area: string) => void }) {
  const [view, setView] = useState<ReviewView>();
  const [area, setArea] = useState(plan.area ?? "");
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const opened = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  async function send(command: ReviewCommand) {
    setBusy(true);
    if (command.type === "select") {
      setView(previous => previous && { ...previous, selected: command.selected, canApprove: false });
    }
    try {
      const response = await fetch("/api/review", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      if (!response.ok) throw new Error();
      if (command.type === "close") {
        back(view?.area ?? area);
        return;
      }
      const next = reviewView.parse(await response.json());
      setView(next);
      setArea(next.area);
    } catch {
      setFailed(true);
    } finally { setBusy(false); }
  }
  const open = useEffectEvent(() => { void send({ type: "open", brief: briefSchema.strip().parse(plan) }); });
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    heading.current?.focus();
    window.scrollTo(0, 0);
    open();
  }, [plan]);

  const ref = view && { task: view.task, revision: view.revision, ticket: view.ticket };
  const locked = busy || !!view?.result || view?.rehearsed;
  const dirty = area !== view?.area;
  return <section className="journey">
    <div className="flex items-center justify-between gap-2">
      <h1 ref={heading} tabIndex={-1}>Review contacts</h1>
      <Button className="reset" disabled={busy} onClick={() => {
        if (!ref || failed) back(view?.area ?? plan.area ?? "");
        else void send({ type: "close", ...ref });
      }}>Back to plan</Button>
    </div>
    {failed ? <p className="bubble mt-5" role="alert">This review is unavailable or expired. Return to your plan to review it again.</p> :
      view && ref ? <div className="workspace">
        <section className="panel enquiry">
          <form className="grid gap-2" onSubmit={e => {
            e.preventDefault();
            void send({ type: "area", ...ref, area });
          }}>
            <label>Search area<input required maxLength={100} disabled={locked} value={area}
              onChange={e => setArea(e.target.value)} /></label>
            <Button type="submit" className="reset" disabled={locked || !dirty || !area.trim()}>Change area</Button>
          </form>
          <h2>Who to ask · {view.selected.length} selected</h2>
          {!view.contacts.length && <p role="status">No matches in this area. Try another area.</p>}
          {view.contacts.map(c => {
            const checked = view.selected.includes(c.id);
            return <label key={c.id} className="recipient">
              <input type="checkbox" checked={checked} aria-label={c.name}
                disabled={locked || dirty || (!checked && view.selected.length >= view.limit)}
                onChange={() => void send({ type: "select", ...ref,
                  selected: checked ? view.selected.filter(id => id !== c.id) : [...view.selected, c.id] })} />
              <span><strong>{c.name}</strong><br />
                {c.category} · {c.area} · {c.language}<br />
                {c.masked && <>{c.masked}<br /></>}
                <span className="text-sm text-muted">{c.source === "demo" ? "Fictional" : c.source === "lead" ? "Search lead" : "Private directory"} · {c.eligibility}<br />
                  Updated {c.updatedAt.slice(0,10)}</span>
              </span>
            </label>;
          })}
        </section>
        <section className="panel">
          <p className="eyebrow">Enquiry only · Revision {view.revision}</p>
          <h2>What Tofu will ask</h2>
          <ol className="list-decimal space-y-2 pl-5">{view.questions.map(q => <li key={q}>{q}</li>)}</ol>
          <h2>What Tofu may share</h2>
          <ul className="flex flex-wrap gap-2">{view.disclosures.map(d => <li key={d} className="pill">{d}</li>)}</ul>
          <p>Only these details. No contact information, bookings, payments or purchases.</p>
          <p className="bubble">Call limit · {view.limit} places at most. A test approval covers one selected place once, with no retries.</p>
          {view.result ? <div className="grid gap-3" role="status">
            <h2>Simulated replies</h2>
            {view.result.map((r, i) => <article className="reply" key={i}><h3>{r.name} · Simulated</h3>{r.reply}</article>)}
            <p>No one was contacted.</p>
            <SpeechSummary count={view.result.filter(r => r.reply !== "No answer.").length} preferred={plan.responseLanguage} />
          </div> : view.rehearsed ? <p role="status">Test approval verified. Rehearsal only. No call placed.</p> : <>
            <Button className="primary" disabled={busy || dirty || !view.selected.length}
              onClick={() => void send({ type: "simulate", ...ref })}>Run simulation</Button>
            <Button className="reset" disabled={busy || dirty || !view.canApprove}
              onClick={() => void send({ type: "approve", ...ref })}>Approve one test call</Button>
            <p className="text-sm text-muted">Test approval requires a pilot session, a configured provider and one eligible participant. This demo can only rehearse the check. No calls are placed.</p>
          </>}
        </section>
      </div> : <p role="status">Finding matches…</p>}
  </section>;
}

