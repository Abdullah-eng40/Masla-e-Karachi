import type { HTMLAttributes } from "react";
import { cn } from "@/components/ui/utils";

export type SkeletonVariant = "line" | "circle" | "card" | "image";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonVariant;
}

const shapes: Record<SkeletonVariant, string> = {
  line: "h-4 w-full rounded-[var(--radius-chip)]",
  circle: "h-10 w-10 rounded-full",
  card: "h-40 w-full rounded-[var(--radius-card)] border border-line",
  image: "aspect-[4/3] w-full rounded-[var(--radius-input)]",
};

/**
 * Placeholder block shown while content loads. A light band sweeps across it (transform only, reverses in Urdu, stops with
 * "reduce motion"). Size it with className.
 */
export default function Skeleton({ variant = "line", className, ...props }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("skeleton", shapes[variant], className)} {...props} />;
}
