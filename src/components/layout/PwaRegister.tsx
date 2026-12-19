"use client";

import { useEffect } from "react";
import { startInstallListener } from "./pwa-install";

/**
 * Registers /sw.js (production only) and starts listening for the install
 * prompt. Renders nothing. If the browser has no service worker support, or
 * registration fails, the website simply works as before.
 */
export default function PwaRegister() {
  useEffect(() => {
    startInstallListener();

    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        /* ignore: the site works without a worker */
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
