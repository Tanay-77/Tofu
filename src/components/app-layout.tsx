"use client";

import { useState, type ReactNode } from "react";
import { CircleHelp, LockKeyhole } from "lucide-react";
import { Button, StatusBadge } from "./ui/primitives";
import { TestCallSetup } from "./test-call-setup";
import { Dialog } from "./ui/dialog";

export function AppLayout({ children, pilot, setup }: { children: ReactNode; pilot: boolean; setup:boolean }) {
  const [help, setHelp] = useState(false);
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="wordmark"><span className="mark" aria-hidden />Tofu</span>
          <StatusBadge>{pilot ? "Pilot" : "Demo"}</StatusBadge>
        </div>
        <div className="flex items-center gap-2">
        {setup && <TestCallSetup pilot={pilot} />}
        <Button aria-label="How it works" className="help" onClick={() => setHelp(true)}>
          <CircleHelp size={18} /><span className={setup ? "hidden sm:inline" : ""}>How it works</span>
        </Button>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center">{children}</main>
      <footer className="flex items-center justify-center gap-2 text-sm text-muted">
        <LockKeyhole size={15} /> {pilot ? "One call per approval · No purchases" : "No calls or purchases · Refresh clears your plan"}
      </footer>
      {help && (
        <Dialog title="How it works" onClose={() => setHelp(false)}>
          <ol className="list-decimal space-y-3 pl-5">
            <li>Talk to Tofu when voice is available, or type your request and try an example.</li>
            <li>Review your enquiry or choose a sample to simulate replies from fictional businesses.</li>
            <li>Run the simulation to compare replies. Cancel to stop pending attempts or reset to start again.</li>
          </ol>
          <p className="mt-5 font-semibold">Voice starts only with your permission. Hands-free mode plans after each pause. Use the recording button to edit before planning. {pilot ? "Live approval can place one real call." : "No real calls are placed."} Refreshing clears the draft.</p>
        </Dialog>
      )}
    </div>
  );
}
