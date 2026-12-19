"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/components/ui/utils";

export interface MarqueeProps {
  /** The items of one pass. They are repeated once more for the seamless loop (the repeat is hidden from screen readers). */
  children: ReactNode;
  /** Seconds for one full pass. Default 40 (calm). */
  duration?: number;
  /** Space between items, any CSS length. Default 2rem. */
  gap?: string;
  /** Accessible name of the strip, read once. */
  label?: string;
  className?: string;
}

/**
 * Slow, CSS-only ticker (the latest-reports strip on Home). Transform only. It moves toward the start of the line
 * (left in English, right in Urdu), pauses on hover, pauses while it is off screen, and with "reduce motion" it does not
 * move at all: it becomes a normal row that can be scrolled with the finger.
 */
export default function Marquee({ children, duration = 40, gap = "2rem", label, className }: MarqueeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      setOnScreen(entries.some((entry) => entry.isIntersecting));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const style = { "--marquee-duration": `${duration}s`, "--marquee-gap": gap } as CSSProperties;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      data-paused={onScreen ? undefined : "true"}
      style={style}
      className={cn("marquee", className)}
    >
      <div className="marquee-track">
        <div className="marquee-copy">{children}</div>
        <div className="marquee-copy" aria-hidden="true" inert>
          {children}
        </div>
      </div>
    </div>
  );
}
