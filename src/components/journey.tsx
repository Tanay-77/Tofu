"use client";

import { useEffect, useState, useReducer, useRef } from "react";
import { RotateCcw } from "lucide-react";
import { choice, matchScenario } from "@/demo/scenarios";
import { draft, isPending, ready, transition, type TaskStatus } from "@/domain/task";
import { Button } from "./ui/primitives";
import type { Enquiry } from "@/domain/enquiry";
import type { VoiceSession } from "@/domain/voice-turn";
import { Composer } from "./composer";
import { Mascot, VoicePortrait } from "./mascot";
import { Planner, type Start } from "./planner";
import { Results } from "./results";

const titles: Record<TaskStatus, string> = {
  draft: "", clarification: "Confirm the details", "plan-review": "Review your plan",
  running: "Simulation in progress", partial: "Partial results", completed: "Simulation complete",
  failed: "No replies received", cancelled: "Simulation cancelled",
};

export function Journey({ external, browserDemo, realtime }: { realtime:boolean; external: boolean; browserDemo:boolean }) {
  const [confirmed,setConfirmed] = useState<Enquiry>();
  const [session,setSession] = useState<VoiceSession>();
  const [start, setStart] = useState<Start>();
  const [task, dispatch] = useReducer(transition, draft);
  const sequence = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const { status, requirements, attempts, selected } = task;
  const scenario = matchScenario(task.request);
  const running = status === "running";
  const current = attempts.find(isPending);
  const clarifying = status === "clarification";
  const reviewing = status === "plan-review";
  const planning = reviewing || clarifying;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [status]);

  // Only one event is scheduled at a time. The reducer also checks the run ID
  // in case a callback was already queued when the user cancelled or reset.
  useEffect(() => {
    if (!running || !current || !scenario || task.mode !== "demo") return;
    const timer = window.setTimeout(() => {
      if (current.status === "queued") {
        dispatch({ type: "start", attemptId: current.id });
      } else {
        const recipient = scenario.recipients.find(b => b.id === current.businessId);
        dispatch({ type: "resolve", attemptId: current.id, at: new Date().toISOString(),
          outcome: recipient?.respond(choice(requirements)) ?? { status: "failed" } });
      }
    }, current.status === "queued" ? 350 : 1800);
    return () => window.clearTimeout(timer);
  }, [running, current, scenario, requirements, task.mode]);

  if (start) return <Planner confirmed={confirmed} session={session} browserDemo={browserDemo} start={start} reset={() => setStart(undefined)} />;
  if (!scenario || status === "draft") return (
    <section className="home">
      <VoicePortrait />
      <h1>What can I take off your <span>plate?</span></h1>
      <p className="tagline">You ask. Tofu calls.</p>
      <Composer realtime={realtime} external={external} onPlan={(request,voice,plan) => { setConfirmed(plan); setSession(voice); setStart(request); }} onSubmit={plan => dispatch({ type: "submit", id: "local-" + ++sequence.current, plan })} />
    </section>
  );

  const business = task.businesses.find(b => b.id === current?.businessId);
  const finished = attempts.filter(a => !isPending(a) && a.status !== "cancelled").length;
  return (
    <section className="journey">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Mascot state={running ? "calling" : task.offers.length ? "finished" : "idle"} />
          <div>
            <p className="eyebrow">Simulated · {scenario.label}</p>
            <h1 tabIndex={-1} ref={heading}>{titles[status]}</h1>
          </div>
        </div>
        <Button className="reset" onClick={() => dispatch({ type: "reset" })}>
          <RotateCcw size={16} /> Reset
        </Button>
      </div>
      {!planning && (
        <div className="progress-panel">
          <div role="status">
            <strong>{finished} of {attempts.length} finished</strong>
            {current && <span> · {current.status === "calling" ? "Simulating call to" : "Queued for"} {business?.name}</span>}
            {!running && <span> · {task.offers.length} replies · {attempts.filter(a => a.status === "cancelled").length} cancelled</span>}
          </div>
          {running && <Button className="reset" onClick={() => dispatch({ type: "cancel" })}>Cancel pending</Button>}
          <progress aria-label="Finished attempts" value={finished} max={attempts.length} />
        </div>
      )}
      <div className="workspace">
        <section className="panel">
          <h2>Conversation</h2>
          <p className="bubble">{task.request}</p>
          <p className="text-sm text-muted">Preferred language · {task.language} · Samples in English</p>
          {clarifying ? (
            <p>Let’s confirm the details before choosing businesses. The options below reflect what this sample supports.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {requirements.map(r => <span className="pill" key={r.id}>{r.value}</span>)}
              </div>
              <details open={reviewing}>
                <summary>Planned questions</summary>
                <ol className="mt-2 list-decimal space-y-2 pl-5">
                  {task.questions.map(q => <li key={q}>{q}</li>)}
                </ol>
              </details>
            </>
          )}
          {task.offers.map(offer => (
            <article key={offer.id} className="reply">
              <h3>{task.businesses.find(b => b.id === offer.businessId)?.name} · Simulated</h3>
              <p>{offer.reply}</p>
            </article>
          ))}
          {!planning && !task.offers.length && <p>{running ? "Waiting for the first reply…" : "No simulated replies to show."}</p>}
          {!clarifying && !running && (
            <Button className="edit" onClick={() => dispatch({ type: "edit" })}>Edit requirements</Button>
          )}
        </section>
        {clarifying && (
          <section className="panel">
            <h2>Requirements</h2>
            {requirements.map(field => (
              <fieldset key={field.id}>
                <legend className="mb-2 font-semibold">{field.label}</legend>
                <div className="flex flex-wrap gap-2">
                  {field.options.map(option => (
                    <Button key={option} className="option" aria-pressed={field.value === option}
                      onClick={() => dispatch({ type: "change", id: field.id, value: option })}>{option}</Button>
                  ))}
                </div>
              </fieldset>
            ))}
            <Button className="primary" disabled={!ready(task)}
              onClick={() => dispatch({ type: "review", questions: scenario.questions(choice(requirements)) })}>
              Review plan
            </Button>
          </section>
        )}
        {reviewing && (
          <section className="panel">
            <h2>Fictional businesses · {selected.length} selected</h2>
            {task.businesses.map(b => (
              <label className="recipient" key={b.id}>
                <input type="checkbox" checked={selected.includes(b.id)}
                  onChange={() => dispatch({ type: "toggle", id: b.id })} />
                <span><strong>{b.name}</strong><br />{b.specialty}</span>
              </label>
            ))}
            <p className="text-sm text-muted">{selected.length ? "Only selected businesses will be simulated. No real calls or bookings." : "Select at least one business to continue."}</p>
            <Button className="primary" disabled={!selected.length} onClick={() => dispatch({
              type: "approve", taskId: task.id, revision: task.revision, at: new Date().toISOString(),
            })}>Run simulation</Button>
            <Button className="reset" disabled>Approve one test call</Button>
            <p className="text-sm text-muted">Fictional contacts only. Call limit · {selected.length}. Only the requirements and questions shown here may be shared.</p>
          </section>
        )}
        {!planning && <Results task={task} />}
      </div>
    </section>
  );
}
