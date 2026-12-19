"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui";
import { getStatusLabel } from "@/components/complaint/types";
import { NEW_NOTIFICATION_EVENT, type NewNotificationDetail } from "./notifications";

/** How long the toast stays before it hides itself. */
export const TOAST_VISIBLE_MS = 6000;

type Locale = "en" | "ur";

/** Toast texts, inline like NotificationBell does (no extra keys in the big messages files). */
export function toastText(locale: Locale, count: number, latestStatus: string) {
  const isUrdu = locale === "ur";
  const status = getStatusLabel(latestStatus, locale);
  return {
    title: isUrdu ? "نئی اطلاع" : "New update",
    body:
      count > 1
        ? isUrdu
          ? `آپ کی ${count} شکایات کی حالت بدل گئی`
          : `${count} of your complaints changed status`
        : isUrdu
          ? `شکایت کی حالت اب: ${status}`
          : `Your complaint status is now: ${status}`,
    view: isUrdu ? "دیکھیں" : "View",
    close: isUrdu ? "بند کریں" : "Close",
  };
}

/**
 * The small message itself (also used by the tests). It sits at the bottom start corner (logical position, so it
 * follows RTL), only the card takes clicks, and the animation is motion-safe.
 */
export function AlertToastView({
  locale,
  count,
  latestStatus,
  onClose,
}: {
  locale: Locale;
  count: number;
  latestStatus: string;
  onClose?: () => void;
}) {
  const text = toastText(locale, count, latestStatus);
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 start-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-neon/40 bg-surface-3 p-4 motion-safe:animate-fade-up"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
          <Icon name="bell" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{text.title}</p>
          <p className="mt-0.5 text-sm leading-snug text-ink-2">{text.body}</p>
          <Link
            href={`/${locale}/notifications`}
            onClick={onClose}
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-neon hover:underline"
          >
            {text.view}
            <Icon name="arrow-right" size={16} mirror />
          </Link>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={text.close}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors duration-200 hover:bg-white/5 hover:text-ink"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

interface ToastState extends NewNotificationDetail {
  /** Changes with every event, so a second alert restarts the 6 second timer. */
  seq: number;
}

/**
 * Shows a small toast when a status check creates fresh alerts (NEW_NOTIFICATION_EVENT from notifications.ts).
 * Mounted by NotificationWatcher. It hides itself after about 6 seconds and has a close button.
 */
export default function NewAlertToast() {
  const pathname = usePathname() ?? "";
  const locale: Locale = pathname === "/ur" || pathname.startsWith("/ur/") ? "ur" : "en";
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    let seq = 0;
    const onNew = (event: Event) => {
      const detail = (event as CustomEvent<NewNotificationDetail>).detail;
      if (!detail || typeof detail.count !== "number" || !detail.latest) return;
      seq += 1;
      setToast({ ...detail, seq });
    };
    window.addEventListener(NEW_NOTIFICATION_EVENT, onNew);
    return () => window.removeEventListener(NEW_NOTIFICATION_EVENT, onNew);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return <AlertToastView locale={locale} count={toast.count} latestStatus={toast.latest.toStatus} onClose={() => setToast(null)} />;
}
