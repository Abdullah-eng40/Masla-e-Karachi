import { ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "./utils";

export type ButtonVariant = "primary" | "action" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

/** Shared by Button and LinkButton so a button and a link-styled-as-button always look identical. */
export const buttonBase =
  "relative inline-flex min-h-11 min-w-11 select-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-button)] font-semibold tracking-[-0.005em] " +
  "transition-[background-color,border-color,color,transform] duration-200 " +
  // Focus ring: 3px accent (lime on dark/night 11.7 to 17.6, olive on light 5.8 to 7.2), above the 3:1 WCAG 2.2 AA minimum.
  "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon " +
  "aria-busy:cursor-progress " +
  "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 " +
  // Pressing shrinks it a little; an arrow icon marked data-arrow slides 4px toward the reading direction on hover.
  "motion-safe:active:scale-[0.97] [&_[data-arrow]]:transition-transform [&_[data-arrow]]:duration-200 " +
  "hover:[&_[data-arrow]]:translate-x-1 rtl:hover:[&_[data-arrow]]:-translate-x-1";

// Primary is the one lime fill on a screen: near-black text on lime (16.1:1). In the light theme lime is a fill only.
// "action" is kept as an alias of "primary" so older call sites still look intentional.
const primary =
  "border border-transparent bg-lime text-on-lime hover:bg-lime-hover active:bg-lime-press";

// Secondary: outline that fills with lime on hover. "outline" is kept as an alias.
const secondary =
  "border border-ink-3 bg-transparent text-ink hover:border-lime hover:bg-lime hover:text-on-lime active:bg-lime-press active:border-lime-press active:text-on-lime";

export const buttonVariants: Record<ButtonVariant, string> = {
  primary,
  action: primary,
  secondary,
  outline: secondary,
  ghost: "border border-transparent bg-transparent text-ink-2 hover:bg-surface-3 hover:text-ink active:bg-surface-2",
  danger:
    "border border-danger/60 bg-danger/10 text-danger hover:border-danger hover:bg-danger hover:text-bg-deep active:bg-danger/80 active:text-bg-deep",
};

export const buttonSizes: Record<ButtonSize, string> = {
  sm: "min-h-11 px-4 text-sm",
  md: "min-h-11 px-5 text-[15px]",
  lg: "min-h-13 px-7 text-base",
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", loading = false, fullWidth = false, disabled, children, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], fullWidth && "w-full", className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && (
        <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
      {children}
    </button>
  );
});

export default Button;
