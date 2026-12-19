"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";

export interface TocItem {
  id: string;
  label: string;
}

/**
 * Table of contents for long text pages. Desktop: a sticky vertical list beside the text.
 * Phones: a horizontal row of chips above it. The current section is tracked while scrolling.
 * Without JavaScript every entry is still a plain anchor link.
 */
export default function DocumentToc({ title, items }: { title: string; items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");
  const chipsRef = useRef<HTMLOListElement>(null);
  const idKey = items.map((item) => item.id).join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = idKey
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    const inView = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target.id);
          else inView.delete(entry.target.id);
        }
        const first = sections.find((el) => inView.has(el.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-88px 0px -55% 0px" }
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [idKey]);

  // Keep the active chip visible inside the horizontal row (phones only).
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[data-active="true"]');
    if (!row || !chip || row.offsetParent === null) return;
    const rowBox = row.getBoundingClientRect();
    const chipBox = chip.getBoundingClientRect();
    row.scrollTo({ left: row.scrollLeft + (chipBox.left - rowBox.left) - (rowBox.width - chipBox.width) / 2 });
  }, [active]);

  return (
    <nav aria-label={title} className="min-w-0 print:hidden lg:sticky lg:top-24">
      {/* Phones and tablets */}
      <ol ref={chipsRef} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:hidden">
        {items.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className="shrink-0">
              <a
                href={`#${item.id}`}
                onClick={() => setActive(item.id)}
                data-active={isActive}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-200",
                  isActive ? "border-neon/50 bg-surface-3 text-ink" : "border-line bg-surface-1 text-ink-2 hover:text-ink"
                )}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ol>

      {/* Desktop */}
      <div className="hidden lg:block">
        <p className="tracking-overline mb-4 text-xs font-semibold text-ink-3">{title}</p>
        <ol className="flex flex-col border-s border-line/60">
          {items.map((item, index) => {
            const isActive = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  onClick={() => setActive(item.id)}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    "-ms-px flex items-baseline gap-3 border-s-2 py-2.5 ps-4 pe-2 text-sm leading-snug transition-colors duration-200",
                    isActive ? "border-neon text-ink" : "border-transparent text-ink-3 hover:text-ink"
                  )}
                >
                  <span className={cn("font-mono text-xs", isActive ? "text-neon" : "text-ink-3")} dir="ltr" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{item.label}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
