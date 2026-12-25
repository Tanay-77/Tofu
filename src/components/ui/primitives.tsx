import type { ComponentProps, ReactNode } from "react";

export function Button({ className = "", type = "button", ...props }: ComponentProps<"button">) {
  return <button type={type} className={`button ${className}`} {...props} />;
}

export function Input({ className = "", ...props }: ComponentProps<"textarea">) {
  return <textarea className={`block w-full resize-none ${className}`} {...props} />;
}

export function StatusBadge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

type PanelProps = { title: string; children: ReactNode };

export function ResultCard({ title, children }: PanelProps) {
  return (
    <article className="rounded-2xl border border-line bg-white p-4 wrap-anywhere">
      <h3 className="mb-1 font-bold">{title}</h3>
      {children}
    </article>
  );
}

export function EmptyState({ title, children }: PanelProps) {
  return (
    <section className="py-5 text-center">
      <h3 className="font-bold">{title}</h3>
      <div className="text-sm text-muted">{children}</div>
    </section>
  );
}
