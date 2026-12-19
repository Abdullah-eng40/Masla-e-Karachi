import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui";

/**
 * Centred card for the staff sign-in screens: lock icon in a soft neon ring, title, short explanation,
 * the fields, and a small privacy note at the bottom. Layout only: it holds no state.
 */
export default function SecureCard({
  icon = "lock",
  title,
  description,
  children,
  footnote,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  children: ReactNode;
  footnote?: string;
}) {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="bg-glow-neon pointer-events-none absolute -inset-x-10 -top-16 h-56 opacity-70" aria-hidden="true" />
      <div className="card-surface relative flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <span
            className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink motion-safe:animate-pulse-ring"
            aria-hidden="true"
          >
            <Icon name={icon} size={28} />
          </span>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
            {description && <p className="text-sm leading-relaxed text-ink-2">{description}</p>}
          </div>
        </div>
        {children}
        {footnote && (
          <p className="flex items-start gap-2 border-t border-line/60 pt-4 text-xs leading-relaxed text-ink-3">
            <Icon name="shield-check" size={16} className="mt-1 text-ink-2" />
            <span>{footnote}</span>
          </p>
        )}
      </div>
    </div>
  );
}
