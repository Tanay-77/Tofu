"use client";

import { useState, type ReactNode } from "react";
import { CircleHelp, LockKeyhole } from "lucide-react";
import { Button, StatusBadge } from "./ui/primitives";
import { Dialog } from "./ui/dialog";

export function AppLayout({ children }: { children: ReactNode }) {
  const [help, setHelp] = useState(false);
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="wordmark"><span className="mark" aria-hidden />Tofu</span>
          <StatusBadge>Demo</StatusBadge>
        </div>
        <Button className="help" onClick={() => setHelp(true)}>
          <CircleHelp size={18} />How it works
        </Button>
      </header>
      <main className="flex flex-1 items-center justify-center">{children}</main>
      <footer className="flex items-center justify-center gap-2 text-sm text-muted">
        <LockKeyhole size={15} /> No calls or purchases · Refresh clears your plan
      </footer>
      {help && (
        <Dialog title="How it works" onClose={() => setHelp(false)}>
          <ol className="list-decimal space-y-3 pl-5">
            <li>Type your request or choose an example.</li>
            <li>Review your enquiry or choose a sample to simulate replies from fictional businesses.</li>
            <li>Run the simulation to compare replies. Cancel to stop pending attempts or reset to start again.</li>
          </ol>
          <p className="mt-5 font-semibold">Voice input, when available, starts only with your permission. Review the transcript before planning. No real calls are placed. Refreshing clears the draft.</p>
        </Dialog>
      )}
    </div>
  );
}
