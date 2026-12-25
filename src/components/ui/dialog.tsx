"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./primitives";

export function Dialog({ title, children, onClose }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id={titleId} className="text-xl font-bold">{title}</h2>
        <Button aria-label="Close" onClick={() => ref.current?.close()}><X size={20} /></Button>
      </div>
      {children}
    </dialog>
  );
}
