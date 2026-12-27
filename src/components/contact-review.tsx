import { useEffect, useEffectEvent, useRef, useState } from "react";
import { briefSchema, type Enquiry } from "@/domain/enquiry";
import { reviewView, type ReviewCommand, type ReviewView } from "@/domain/review-contract";
import { copyFor } from "@/domain/voice-turn";
import type { Language } from "@/domain/speech";
import { demo } from "@/demo/discovery";
import { ReviewService } from "@/domain/review-service";
import { LiveCallResults } from "./live-call-results";
import { SpeechSummary } from "./speech-summary";
import { Button } from "./ui/primitives";

export function ContactReview({ plan, back, browserDemo, voiceLanguage }: { voiceLanguage?:Language; plan: Enquiry; back: (area: string) => void; browserDemo:boolean }) {
  const [local,setLocal] = useState(() => browserDemo ? new ReviewService(demo,{find:()=>[]}) : null);
  const [view, setView] = useState<ReviewView>();
  const [area, setArea] = useState(plan.area ?? "");
  const [busy, setBusy] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [failed, setFailed] = useState(false);
  const opened = useRef(false);
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  async function send(command: ReviewCommand) {
    const liveStart = command.type === "approve-live" && view?.bolna;
    if (liveStart) {
      if (started.current) return;
      started.current = true;
    }
    setBusy(true);
    setConfirmed(false);
    if (command.type === "select") {
      setView(previous => previous && { ...previous, selected: command.selected, canApprove: false });
    }
    try {
      let data: unknown;
      if (local) {
        // Fictional data in this tab only. No pilot, provider or network dispatch.
        data = local.execute({owner:"demo",operator:()=>null,provider:()=>null},command);
      } else {
        const response = await fetch(liveStart ? "/api/calls/start" : "/api/review", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
        });
        if (!response.ok) throw new Error();
        if (command.type !== "close") data = await response.json();
      }
      if (command.type === "close") {
        back(view?.area ?? area);
        return;
      }
      const next = reviewView.parse(data);
      setView(next);
      setArea(next.area);
    } catch {
      setUncertain(command.type === "approve-live");
      setFailed(true);
    } finally { setBusy(false); }
  }
  function simulateOnly() {
    const service = new ReviewService(demo,{find:()=>[]});
    const initial = service.execute({owner:"demo",operator:()=>null,provider:()=>null},
      {type:"open",brief:{...briefSchema.strip().parse(plan),area:view?.area ?? plan.area}});
    if (initial) {
      setLocal(service);
      setView(initial);
      setArea(initial.area);
      setConfirmed(false);
    }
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
  const locked = busy || !!view?.dispatchState || !!view?.result || view?.rehearsed;
  const dirty = area !== view?.area;
  const selected = view?.contacts.find(contact=>contact.id===view.selected[0]);
  const direct = voiceLanguage && view?.live && view.bolna && view.canApprove && selected?.masked &&
    view.revision===1 && view.selected.length===1;
  return <section className="journey">
    <div className="flex items-center justify-between gap-2">
      <h1 ref={heading} tabIndex={-1}>Review contacts</h1>
      <Button className="reset" disabled={busy} onClick={() => {
        if (!ref || failed || view?.dispatchState || view?.result) back(view?.area ?? plan.area ?? "");
        else void send({ type: "close", ...ref });
      }}>Back to plan</Button>
    </div>
    {failed ? <p className="bubble mt-5" role="alert">{uncertain ? "Dispatch could not be confirmed. Do not retry. Have the operator check the attempt record." : "This review is unavailable or expired. Return to your plan to review it again."}</p> :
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
          {!view.contacts.length && <p role="status">{view.bolna ? "Open Test Call Setup to check consent, then reopen this review." : "No matches in this area. Try another area."}</p>}
          {view.bolna && !view.contacts.length && <Button className="reset" disabled={busy || dirty}
            onClick={simulateOnly}>Use fictional contacts for simulation</Button>}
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
          <p className="eyebrow">{view.result || !view.live ? "Simulation" : "Live Call"} · Enquiry only · Revision {view.revision}</p>
          {view.live && !view.result && !view.dispatchState && <strong className="bubble">Live pilot · Approval can place one real call immediately. No automatic retry.</strong>}
          <h2>What Tofu will ask</h2>
          <ol className="list-decimal space-y-2 pl-5">{view.questions.map(q => <li key={q}>{q}</li>)}</ol>
          <h2>What Tofu may share</h2>
          <ul className="flex flex-wrap gap-2">{view.disclosures.map(d => <li key={d} className="pill">{d}</li>)}</ul>
          {view.bolna && <p>Bolna receives the selected business name, category, area and language along with the details and questions shown.</p>}
          <p>Only these details. No contact information, bookings, payments or purchases.</p>
          <p className="bubble">Call limit · {view.limit} places at most. A test approval covers one selected place once, with no retries.</p>
          {view.executionId ? <LiveCallResults id={view.executionId} /> : view.dispatchState ? <p role="status">{{
            submitted: "Sarvam accepted the request. The outcome requires operator verification.",
            rejected: "The provider rejected the request. This counts as one attempt.",
            reconcile: "Call status unknown. Do not retry. Check the attempt record and provider dashboard.",
          }[view.dispatchState]}</p> : view.result ? <div className="grid gap-3" role="status">
            <h2>Simulated replies</h2>
            {view.result.map((r, i) => <article className="reply" key={i}><h3>{r.name} · Simulated</h3>{r.reply}</article>)}
            <p>No one was contacted.</p>
            <SpeechSummary count={view.result.filter(r => r.reply !== "No answer.").length} preferred={plan.responseLanguage} />
          </div> : view.rehearsed ? <p role="status">Test approval verified. Rehearsal only. No call placed.</p> : <>
            <Button className={direct ? "reset" : "primary"} disabled={busy || dirty || !view.selected.length}
              onClick={() => void send({ type: "simulate", ...ref })}>Run simulation</Button>
            {view.live && view.canApprove && !direct && <label key={view.ticket}>
              <input type="checkbox" checked={confirmed} disabled={busy || dirty}
                onChange={event => setConfirmed(event.target.checked)} /> I approve one real enquiry call now to {view.contacts.find(c => c.id === view.selected[0])?.name} with only the questions and details shown.
            </label>}
            {direct && voiceLanguage ? <Button className="primary px-4" disabled={busy || dirty}
              lang={voiceLanguage} onClick={()=>void send({type:"approve-live",confirm:true,...ref})}>
              {copyFor(voiceLanguage).call} · {selected?.masked}
            </Button> : <Button className="reset" disabled={busy || dirty || !view.canApprove || (view.live && !confirmed)}
              onClick={() => void send(view.live ? { type:"approve-live", confirm:true, ...ref } :
                { type:"approve", ...ref })}>{view.bolna ? "Approve & Call My Number" : "Approve one test call"}</Button>}
            <p className="text-sm text-muted">{view.bolna ?
              "Bolna will call only the verified test phone shown above. Each approval allows one attempt." : view.live ?
              "Requires the allowlisted participant, current consent, an open pilot window and unused budget. Callback results are unverified." :
              "Test approval requires a pilot session, a configured provider and one eligible participant. This demo can only rehearse the check. No calls are placed."}</p>
          </>}
        </section>
      </div> : <p role="status">Finding matches…</p>}
  </section>;
}

