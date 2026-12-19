"use client";

import { useEffect, useRef, useState } from "react";
import { formatNumber, type AppLocale } from "@/app/_lib/format";

export interface CountUpProps {
  value: number;
  locale: AppLocale;
  /** Animation length in milliseconds. */
  duration?: number;
  className?: string;
}

/**
 * Counts from 0 up to `value` once, when it scrolls into view (digits follow the locale: Urdu pages count in Urdu digits).
 * Server render, no-JS and reduced motion show the final number straight away. Screen readers always get the final
 * number, never the running count.
 */
export default function CountUp({ value, locale, duration = 1200, className }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;

    let frame = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
        setDisplay(Math.round(value * eased));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      setDisplay(0);
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          run();
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration]);

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      <span aria-hidden="true">{formatNumber(display, locale)}</span>
      <span className="sr-only">{formatNumber(value, locale)}</span>
    </span>
  );
}
