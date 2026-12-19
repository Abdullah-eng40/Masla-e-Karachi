import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui";

export interface Chip {
  label: string;
  href: string;
  active: boolean;
  /** Optional small icon before the label. */
  icon?: ReactNode;
}

/**
 * Server-rendered filter chips: each chip is just a link with different ?query params.
 * `scroll`: on phones the chips sit in one swipeable row instead of wrapping onto many lines.
 * Scroll rows bleed to the edge of a `p-4` parent (negative margin), so use them inside one.
 */
export default function FilterChips({
  chips,
  label,
  scroll = false,
}: {
  chips: Chip[];
  label?: string;
  scroll?: boolean;
}) {
  return (
    <div className={cn("flex gap-2", scroll ? "flex-col sm:flex-row sm:items-center sm:gap-4" : "flex-wrap items-center")}>
      {label && (
        <span className={cn("eyebrow", scroll && "sm:w-20 sm:shrink-0")}>
          {label}
        </span>
      )}
      <div
        className={cn(
          "flex gap-2",
          scroll ? "no-scrollbar -mx-4 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" : "flex-wrap"
        )}
      >
        {chips.map((chip) => (
          <Link
            key={chip.href}
            href={chip.href}
            aria-current={chip.active ? "true" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius-chip)] border px-3.5 text-sm font-medium transition-[background-color,border-color,color] duration-200",
              chip.active
                ? "border-ink bg-ink text-bg"
                : "border-[var(--card-border)] bg-transparent text-ink-2 hover:border-[var(--card-border-hover)] hover:text-ink"
            )}
          >
            {chip.icon}
            {chip.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
