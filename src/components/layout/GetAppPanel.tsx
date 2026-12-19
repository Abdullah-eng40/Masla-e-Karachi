"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button, Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { getLocaleFromPathname } from "./locale";
import {
  getInAppBrowser,
  getInAppBrowserOnServer,
  getInstallState,
  getInstallStateOnServer,
  promptInstall,
  subscribeInstall,
} from "./pwa-install";

/**
 * The big Get App control of the /app page. One of four things is shown, never a fake store badge:
 *  - Android / Chrome / Edge: a large button that opens the real install dialog.
 *  - iPhone: points to the three steps below.
 *  - Inside WhatsApp / Facebook / Instagram: asks to open the page in Chrome or Safari first.
 *  - Already installed: says so. Anything else: says which browser to use.
 */
export default function GetAppPanel() {
  const pathname = usePathname();
  const t = getMessages(getLocaleFromPathname(pathname));
  const a = t.app;
  const state = useSyncExternalStore(subscribeInstall, getInstallState, getInstallStateOnServer);
  const inApp = useSyncExternalStore(subscribeInstall, getInAppBrowser, getInAppBrowserOnServer);

  if (state === "installed") {
    return (
      <div className="card-filled flex items-start gap-3 p-4" role="status">
        <Icon name="check-circle" size={22} className="mt-0.5 shrink-0 text-ink" />
        <div>
          <p className="font-semibold text-ink">{a.installedTitle}</p>
          <p className="mt-1 text-sm text-ink-2">{a.installedText}</p>
        </div>
      </div>
    );
  }

  if (inApp) {
    return (
      <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-warn/40 bg-warn/10 p-4" role="note">
        <Icon name="alert-triangle" size={22} className="mt-0.5 shrink-0 text-warn" />
        <div>
          <p className="font-semibold text-ink">{a.inAppTitle}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{a.inAppText}</p>
        </div>
      </div>
    );
  }

  if (state === "prompt") {
    return (
      <Button type="button" size="lg" onClick={() => void promptInstall()} className="w-full sm:w-auto">
        <Icon name="download" size={20} />
        {a.getApp}
      </Button>
    );
  }

  if (state === "ios") {
    return (
      <a
        href="#ios-guide"
        className="inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-[var(--radius-button)] bg-lime px-7 text-base font-semibold text-on-lime transition-colors duration-200 hover:bg-lime-hover focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon sm:w-auto"
      >
        <Icon name="share-ios" size={20} />
        {a.iosTitle}
      </a>
    );
  }

  return <p className="max-w-md text-sm leading-relaxed text-ink-2">{a.unavailableText}</p>;
}
