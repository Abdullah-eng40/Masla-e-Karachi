import { HTMLAttributes } from "react";
import { Icon, type IconName } from "./icons";
import { cn } from "./utils";

export type BadgeVariant =
  | "pending"
  | "inProgress"
  | "resolved"
  | "overdue"
  | "communityResolved"
  | "verified"
  | "neutral";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Small icon before the label. Defaults to on. Status never relies on colour alone: icon and label are always shown. */
  dot?: boolean;
}

/**
 * Status colours come from the theme tokens, so they follow Dark / Night / Light:
 * pending = grey, in progress = amber (warn), resolved = lime accent (olive in Light), overdue = red.
 * Contrast of the label on its own tint stays above 4.5:1 in every theme (tokens are measured in globals.css).
 */
const variants: Record<BadgeVariant, { wrap: string; icon: IconName; iconClass?: string }> = {
  pending: { wrap: "border-line bg-transparent text-ink-2", icon: "clock" },
  inProgress: { wrap: "border-warn/50 bg-warn/10 text-warn", icon: "refresh", iconClass: "motion-safe:animate-pulse" },
  resolved: { wrap: "border-neon/40 bg-neon/10 text-neon", icon: "check-circle" },
  communityResolved: { wrap: "border-neon/40 bg-neon/10 text-neon", icon: "users" },
  overdue: { wrap: "border-danger/50 bg-danger/10 text-danger", icon: "alert-triangle" },
  verified: { wrap: "border-line bg-surface-3 text-ink", icon: "shield-check" },
  neutral: { wrap: "border-line/70 bg-surface-3 text-ink-2", icon: "info" },
};

/**
 * Status tag used on complaint cards, the detail page and rankings.
 * English: small mono capitals (12px). Urdu keeps the normal Nastaliq text: capitals and tracking would break the letters.
 */
export default function Badge({ className, variant = "neutral", dot = true, children, ...props }: BadgeProps) {
  const v = variants[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-pill)] border px-2 py-0.5 text-xs font-medium",
        "ltr:font-mono ltr:uppercase ltr:tracking-[0.06em]",
        v.wrap,
        className
      )}
      {...props}
    >
      {dot && <Icon name={v.icon} size={12} strokeWidth={2.25} className={v.iconClass} />}
      {children}
    </span>
  );
}
