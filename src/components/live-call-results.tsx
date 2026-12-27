import { useEffect, useState } from "react";
import { callResult, isTerminal, type CallResult } from "@/domain/call-result";
import { Button, ResultCard } from "./ui/primitives";

function ExecutionDetails({ result }: { result: CallResult }) {
  const usable = result.answers.some(item => item.answer !== null);
  return <div className="grid gap-3">
    <ResultCard title="Call outcome">
      <p>{result.status} · {result.duration === null ? "Duration unavailable" : result.duration + " seconds"}</p>
      <p className="whitespace-pre-wrap">{result.summary ?? "No call summary returned."}</p>
    </ResultCard>
    <ResultCard title="Extracted answers">
      {result.answers.map((row,i) => <div className="mt-2" key={i}>
        <strong>{row.name}</strong>
        <p className="whitespace-pre-wrap">{row.answer ?? "Skipped or invalid"}</p>
        {row.confidence !== null && <p className="text-sm text-muted">Confidence · {Math.round(row.confidence * 100)}%</p>}
      </div>)}
      {!usable && <p>No usable extraction returned. Check the agent’s post-call extraction settings for “Confirmed facts” and “Unanswered questions”.</p>}
      {usable && <p className="mt-2 text-sm text-muted">Bolna extracted these answers. Check them against the conversation.</p>}
    </ResultCard>
    <ResultCard title="Conversation transcript">
      <p className="whitespace-pre-wrap">{result.transcript ?? "Transcript unavailable."}</p>
    </ResultCard>
  </div>;
}

export function LiveCallResults({ id }: { id: string }) {
  const [result, setResult] = useState<CallResult>();
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let reading = false;
    const interval = window.setInterval(poll, 3000);
    const deadline = window.setTimeout(() => {
      cleanup();
      setProblem("Tracking timed out. The call may still be processing.");
    }, 300000);
    function cleanup() {
      window.clearInterval(interval);
      window.clearTimeout(deadline);
      controller.abort();
    }
    async function poll() {
      if (reading) return;
      reading = true;
      try {
        const response = await fetch("/api/calls/" + encodeURIComponent(id), {
          cache:"no-store", signal:AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw new Error();
        const next = callResult.parse(await response.json());
        if (controller.signal.aborted) return;
        if (next.id !== id) throw new Error();
        setResult(next);
        if (isTerminal(next.status)) cleanup();
      } catch {
        if (!controller.signal.aborted) {
          cleanup();
          setProblem("Could not retrieve the call. Check your session or try reading the status again.");
        }
      } finally { reading = false; }
    }
    if (round > 0) void poll();
    return cleanup;
  }, [id, round]);

  return <section className="grid gap-3" aria-label="Live call results">
    <p className="eyebrow">Live Call · Bolna</p>
    <p className="text-sm text-muted">Execution ID · {id}</p>
    <p className="bubble" role="status">{result?.status ?? "queued"}
      {result?.status === "call-disconnected" && " · Waiting for Bolna to finish processing."}</p>
    {problem && <>
      <p role="alert">{problem} No new call will be placed.</p>
      <Button className="reset" onClick={() => { setProblem(""); setRound(value => value + 1); }}>Check status again</Button>
    </>}
    {result && isTerminal(result.status) && <ExecutionDetails result={result} />}
  </section>;
}
