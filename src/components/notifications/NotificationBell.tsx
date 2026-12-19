"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui";
import { NOTIFICATIONS_EVENT, countUnread, readNotificationsRaw } from "./notifications";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(NOTIFICATIONS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(NOTIFICATIONS_EVENT, onChange);
  };
}

function getServerSnapshot(): string | null {
  return null;
}

/** Bell icon in the header with an unread count. Reads only this browser's localStorage. */
export default function NotificationBell({ locale, onNavigate }: { locale: "en" | "ur"; onNavigate?: () => void }) {
  const isUrdu = locale === "ur";
  const raw = useSyncExternalStore<string | null>(subscribe, readNotificationsRaw, getServerSnapshot);
  const unread = countUnread(raw);

  const label = isUrdu
    ? unread > 0
      ? `اطلاعات، ${unread} نئی`
      : "اطلاعات"
    : unread > 0
      ? `Notifications, ${unread} new`
      : "Notifications";

  return (
    <Link
      href={`/${locale}/notifications`}
      onClick={onNavigate}
      aria-label={label}
      title={label}
      className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink transition-colors duration-200 hover:border-neon/60 hover:text-neon"
    >
      {unread > 0 && (
        // Soft ring around the bell while something is unread. Motion-safe: with reduce motion it is a still ring.
        <span
          className="pointer-events-none absolute -inset-0.5 rounded-xl border-2 border-neon/70 motion-safe:animate-glow-breathe"
          aria-hidden="true"
        />
      )}
      <Icon name="bell" size={20} />
      {unread > 0 && (
        <span
          className="absolute -end-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-lime px-1 text-xs font-bold leading-none text-on-lime"
          aria-hidden="true"
        >
          {unread > 9 ? "9+" : unread}
        </span>
      )}
      {/* Polite announcement for screen readers when the number of unread alerts changes */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {unread > 0 ? label : ""}
      </span>
    </Link>
  );
}
