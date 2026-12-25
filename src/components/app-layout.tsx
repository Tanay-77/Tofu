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
        <LockKeyhole size={15} /> Your draft stays on this device
      </footer>
      {help && (
        <Dialog title="How it works" onClose={() => setHelp(false)}>
          <ol className="list-decimal space-y-3 pl-5">
            <li>Type your request or choose an example.</li>
            <li>Select the language you’d like Tofu to use on the call.</li>
            <li>Press the arrow to preview your draft. Close the preview to edit it.</li>
          </ol>
          <p className="mt-5 font-semibold">This demo can’t record audio, search for businesses or place calls. Refreshing clears the draft.</p>
        </Dialog>
      )}
    </div>
  );
}
