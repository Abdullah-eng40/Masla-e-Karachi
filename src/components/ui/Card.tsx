import { HTMLAttributes, forwardRef } from "react";
import { cn } from "./utils";

export type CardAccent = "none" | "teal" | "amber" | "red" | "green" | "blue";

/**
 * flat = default outlined surface. filled = no border, one surface step lighter (so not every block is a box).
 * raised = lighter surface with a hard 2px offset line. highlight = the only one with a lime edge.
 */
export type CardVariant = "flat" | "filled" | "raised" | "highlight";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Surface hierarchy. Defaults to "flat" so existing call sites need no change. */
  variant?: CardVariant;
  /** Thin top bar that echoes a status at a glance. */
  accent?: CardAccent;
  /** Hover lift of 2px, for cards that are clickable. Only highlight cards also get a stronger lime edge. */
  interactive?: boolean;
}

// Old accent names keep working; they now map onto the new palette.
const accentColors: Record<CardAccent, string> = {
  none: "",
  teal: "before:bg-neon",
  green: "before:bg-neon",
  blue: "before:bg-ink-2",
  amber: "before:bg-warn",
  red: "before:bg-danger",
};

const variantClasses: Record<CardVariant, string> = {
  flat: "card-flat",
  filled: "card-filled",
  raised: "card-raised",
  highlight: "card-highlight",
};

/** Base surface: a layer with a hairline border (none for "filled"). No blur shadows; only "highlight" has a lime edge. */
export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { className, variant = "flat", accent = "none", interactive = false, children, ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn(
        "relative overflow-hidden",
        variantClasses[variant] ?? variantClasses.flat,
        accent !== "none" && "before:absolute before:inset-x-0 before:top-0 before:h-0.5",
        accentColors[accent],
        interactive && "hover-lift",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-4 pb-0 sm:p-6 sm:pb-0", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-lg font-semibold tracking-tight text-ink", className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-ink-2", className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4 sm:p-6", className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center gap-3 border-t border-line/70 p-4 sm:p-6", className)} {...props} />;
}

export default Card;
