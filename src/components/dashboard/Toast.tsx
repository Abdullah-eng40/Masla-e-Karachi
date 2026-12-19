"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, cn } from "@/components/ui";

export type ToastTone = "success" | "error" | "warning";

export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

/** Small toast queue for the staff screens. At most three toasts are kept; older ones drop off. */
export function useToasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((tone: ToastTone, message: string) => {
    counter.current += 1;
    const id = counter.current;
    setItems((list) => [...list.slice(-2), { id, tone, message }]);
  }, []);

  return { items, push, dismiss };
}

const BAR: Record<ToastTone, string> = {
  success: "bg-neon",
  error: "bg-danger",
  warning: "bg-warn",
};

const ICON_TONE: Record<ToastTone, string> = {
  success: "text-neon",
  error: "text-danger",
  warning: "text-warn",
};

function ToastCard({ item, onDismiss, dismissLabel }: { item: ToastItem; onDismiss: (id: number) => void; dismissLabel: string }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(item.id), item.tone === "error" ? 9000 : 6000);
    return () => window.clearTimeout(timer);
  }, [item.id, item.tone, onDismiss]);

  const duration = item.tone === "error" ? 9000 : 6000;

  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface-2 py-3 ps-5 pe-2 shadow-[var(--shadow-raised)] motion-safe:animate-sheet-in"
    >
      <span className={cn("absolute inset-y-0 start-0 w-1", BAR[item.tone])} aria-hidden="true" />
      {/* Time left: a thin bar shrinks over the same time the toast stays. Only transform is animated; hidden with reduced motion. */}
      <span
        className={cn("absolute inset-x-0 bottom-0 hidden h-0.5 origin-left opacity-60 rtl:origin-right motion-safe:block motion-safe:animate-toast-progress", BAR[item.tone])}
        style={{ animationDuration: `${duration}ms` }}
        aria-hidden="true"
      />
      <Icon name={item.tone === "success" ? "check-circle" : "alert-triangle"} size={20} className={cn("mt-1", ICON_TONE[item.tone])} />
      <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink">{item.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label={dismissLabel}
        className="-my-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-button)] text-ink-3 transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** Renders the toast stack: bottom centre on phones, bottom end on larger screens. */
export function ToastViewport({
  items,
  onDismiss,
  dismissLabel,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
  dismissLabel: string;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:end-6 sm:items-end">
      {items.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={onDismiss} dismissLabel={dismissLabel} />
      ))}
    </div>
  );
}
