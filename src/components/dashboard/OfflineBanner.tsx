"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Thin notice that appears only while the browser reports no connection, and disappears by itself. */
export default function OfflineBanner({ message }: { message: string }) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );
  if (online) return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-ink">
      <Icon name="wifi-off" size={18} className="mt-1 text-warn" />
      <span>{message}</span>
    </div>
  );
}
