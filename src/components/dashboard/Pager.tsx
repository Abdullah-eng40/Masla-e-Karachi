"use client";

import { Icon, cn } from "@/components/ui";

/** Compact pager for in-page lists: previous / next arrows (mirrored in Urdu) and numbered pills. */
export default function Pager({
  page,
  pages,
  onChange,
  prevLabel,
  nextLabel,
  statusLabel,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  prevLabel: string;
  nextLabel: string;
  /** Short text such as "Page 2 of 5", read out by screen readers. */
  statusLabel: string;
}) {
  if (pages <= 1) return null;

  const first = Math.max(1, Math.min(page - 2, pages - 4));
  const last = Math.min(pages, first + 4);
  const numbers: number[] = [];
  for (let n = first; n <= last; n += 1) numbers.push(n);

  const arrow = "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink-2 transition-colors hover:border-neon/60 hover:text-neon disabled:pointer-events-none disabled:opacity-40";

  return (
    <nav aria-label={statusLabel} className="flex flex-wrap items-center justify-center gap-2 pt-2">
      <button type="button" className={arrow} onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label={prevLabel}>
        <Icon name="arrow-left" size={18} mirror />
      </button>
      {numbers.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          aria-current={n === page ? "page" : undefined}
          className={cn(
            "inline-flex h-10 min-w-10 items-center justify-center rounded-xl border px-2 font-mono text-sm tabular transition-colors",
            n === page ? "border-ink bg-ink text-bg" : "border-line bg-surface-2 text-ink-2 hover:border-neon/60 hover:text-neon"
          )}
        >
          {n}
        </button>
      ))}
      <button type="button" className={arrow} onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label={nextLabel}>
        <Icon name="arrow-right" size={18} mirror />
      </button>
      <span className="sr-only" aria-live="polite">
        {statusLabel}
      </span>
    </nav>
  );
}
