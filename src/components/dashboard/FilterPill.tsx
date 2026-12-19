import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** Toggle chip used in the staff filter bars. Selected = neon fill with dark text. */
export default function FilterPill({
  active,
  onClick,
  children,
  count,
  tone = "neon",
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
  tone?: "neon" | "danger";
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-200",
        active
          ? tone === "danger"
            ? "border-danger bg-danger text-bg"
            : "border-ink bg-ink text-bg"
          : tone === "danger"
            ? "border-line bg-surface-2 text-ink-2 hover:border-danger/60 hover:text-danger"
            : "border-line bg-surface-2 text-ink-2 hover:border-neon/60 hover:text-neon"
      )}
    >
      {children}
      {count !== undefined && (
        <span className={cn("font-mono text-xs tabular", active ? "text-bg/80" : "text-ink-3")} dir="ltr">
          {count}
        </span>
      )}
    </button>
  );
}
