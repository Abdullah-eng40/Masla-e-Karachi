"use client";

import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import { cn } from "@/components/ui/utils";

type RevealState = "visible" | "hidden" | "shown";

/** Where the content comes from. start / end follow the reading direction (they swap in Urdu). */
export type RevealFrom = "up" | "down" | "start" | "end" | "fade";

export interface RevealProps {
  children: ReactNode;
  /** Delay in milliseconds, for staggering siblings. */
  delay?: number;
  /** Position in a list: adds index * stagger to the delay, so siblings arrive one after another. */
  index?: number;
  /** Milliseconds between two siblings when `index` is used. Default 70, capped at 420 in total. */
  stagger?: number;
  /** Direction the content moves from. Default "up". */
  from?: RevealFrom;
  /** true (default): plays once. false: hides again when it leaves the screen and plays again on return. */
  once?: boolean;
  className?: string;
  as?: ElementType;
}

/**
 * Fades and slides its children in when they scroll into view (transform and opacity only, about 600 ms).
 * Server render and no-JS: content is simply visible. Content already on screen at load stays visible; only content
 * below the fold is hidden and revealed later. Reduced motion: never hidden.
 */
export default function Reveal({
  children,
  delay = 0,
  index,
  stagger = 70,
  from = "up",
  once = true,
  className,
  as: Tag = "div",
}: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<RevealState>("visible");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;

    setState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible) {
          setState("shown");
          if (once) observer.disconnect();
        } else if (!once) {
          setState("hidden");
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [once]);

  const totalDelay = delay + (index ? Math.min(index * stagger, 420) : 0);
  const style: CSSProperties | undefined = state === "shown" && totalDelay ? { transitionDelay: `${totalDelay}ms` } : undefined;

  return (
    <Tag
      ref={ref}
      style={style}
      data-reveal={state === "hidden" ? from : undefined}
      className={cn(state === "hidden" && "reveal-hidden", state === "shown" && "reveal-shown", className)}
    >
      {children}
    </Tag>
  );
}
