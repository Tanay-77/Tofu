import { isComplete, type Task } from "@/domain/task";
import { SpeechSummary } from "./speech-summary";
import { ResultCard } from "./ui/primitives";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0 });

export function Results({ task }: { task: Task }) {
  const complete = task.offers.filter(isComplete);
  const best = complete.sort((a, b) => Number(a.totalPaise) - Number(b.totalPaise))[0];
  const name = (id: string) => task.businesses.find(b => b.id === id)?.name;
  return (
    <section className="panel">
      <h2>Simulated results</h2>
      {task.status !== "running" && (
        <p className="summary">
          {best ? <><strong>{name(best.businessId)}</strong> {complete.length === 1
            ? "gave the only complete reply." : "has the lowest confirmed total among complete replies."}</>
            : "No complete reply to recommend. Try adjusting your selection."}
          {task.status === "partial" && " Some details or replies are missing."}
        </p>
      )}
      {task.status !== "running" && <SpeechSummary count={task.offers.length} best={best && name(best.businessId)} />}
      {task.attempts.map(attempt => {
        const offer = task.offers.find(o => o.attemptId === attempt.id);
        return (
          <ResultCard key={attempt.id} title={name(attempt.businessId) ?? attempt.businessId}>
            {offer ? (
              <>
                <p className="mb-2 text-sm text-muted">Simulated · {isComplete(offer) ? "Complete" : "Missing details"}</p>
                <dl>
                  <div><dt>Total</dt><dd>{offer.totalPaise === null ? "Unknown" : money.format(offer.totalPaise / 100)}</dd></div>
                  {Object.entries(offer.facts).map(([key, value]) => (
                    <div key={key}><dt>{key}</dt><dd>{value ?? "Unknown"}</dd></div>
                  ))}
                </dl>
              </>
            ) : <p className="capitalize text-muted">{attempt.status === "calling" ? "Simulating call…" : attempt.status}</p>}
          </ResultCard>
        );
      })}
    </section>
  );
}
