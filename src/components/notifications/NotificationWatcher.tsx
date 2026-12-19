"use client";

import { useEffect } from "react";
import NewAlertToast from "./NewAlertToast";
import { checkForStatusChanges } from "./notifications";

const INTERVAL_MS = 3 * 60 * 1000;

/**
 * Invisible (apart from the small new-alert toast it mounts). While the site is open it checks the saved complaints for status changes: once when a
 * page loads, whenever the tab becomes visible again, when the window gets focus, when the browser comes
 * back online, and every 3 minutes (only while the tab is visible). Every check respects the 3 minute
 * minimum gap (shared between tabs) and the back-off after failures, so it never floods the server.
 */
export default function NotificationWatcher() {
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void checkForStatusChanges();
    };

    void checkForStatusChanges();

    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    const timer = window.setInterval(check, INTERVAL_MS);

    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      window.clearInterval(timer);
    };
  }, []);

  return <NewAlertToast />;
}
