import type { ReactNode } from "react";

/**
 * Header block of the list-style pages (Feed, Map, ...): a small mono label with a line before it (eyebrow), a big title, a
 * one-line subtitle and an optional action on the far side. A faint grid sits behind it; there is no glow and no pill.
 * `compact` keeps it short for pages whose main content (a map) should be seen without scrolling.
 */
export default function PageHero({
  eyebrow,
  title,
  subtitle,
  action,
  compact = false,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <section className="relative overflow-hidden border-b border-[var(--hairline)]">
      <div className="bg-grid absolute inset-0" aria-hidden="true" />
      <div
        className={
          compact
            ? "relative mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-9 sm:px-6 sm:py-11 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:px-8"
            : "relative mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-12 sm:px-6 sm:py-16 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:px-8"
        }
      >
        <div className="flex max-w-3xl flex-col items-start gap-4">
          {eyebrow && (
            <p className="eyebrow flex items-center gap-3 motion-safe:animate-fade-up">
              <span className="h-px w-8 bg-ink-3" aria-hidden="true" />
              {eyebrow}
            </p>
          )}
          <h1
            className={compact ? "text-[length:var(--text-h2)] motion-safe:animate-fade-up" : "text-[length:var(--text-h1)] motion-safe:animate-fade-up"}
            style={{ animationDelay: "80ms" }}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="max-w-2xl text-sm leading-relaxed text-ink-2 motion-safe:animate-fade-up sm:text-base" style={{ animationDelay: "160ms" }}>
              {subtitle}
            </p>
          )}
        </div>
        {action && (
          <div className="motion-safe:animate-fade-up" style={{ animationDelay: "240ms" }}>
            {action}
          </div>
        )}
      </div>
    </section>
  );
}
