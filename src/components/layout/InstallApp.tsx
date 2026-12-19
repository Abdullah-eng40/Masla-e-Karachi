"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button, Card, CardContent, Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { getLocaleFromPathname } from "./locale";
import { getInstallState, getInstallStateOnServer, promptInstall, subscribeInstall } from "./pwa-install";

export interface InstallAppProps {
  /** "footer": small text button on the dark footer (hidden when install is not possible).
   *  "card": full row for the Settings page (always shown, explains the current state). */
  variant?: "footer" | "card";
}

/**
 * "Install app" control. Chrome / Edge / Android: real install dialog.
 * iPhone / iPad: a short "Add to Home Screen" hint. Already installed or no
 * install support: the footer shows nothing, Settings explains it.
 */
export default function InstallApp({ variant = "footer" }: InstallAppProps) {
  const pathname = usePathname();
  const t = getMessages(getLocaleFromPathname(pathname)).pwa;
  const state = useSyncExternalStore(subscribeInstall, getInstallState, getInstallStateOnServer);

  if (variant === "footer") {
    if (state === "prompt") {
      return (
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-button)] border border-[var(--card-border)] px-3.5 text-sm font-medium text-ink-2 transition-colors duration-200 hover:border-[var(--card-border-hover)] hover:text-ink"
        >
          <Icon name="download" size={16} />
          {t.installAction}
        </button>
      );
    }
    if (state === "ios") return <p className="max-w-xs text-xs text-ink-3">{t.installIos}</p>;
    return null;
  }

  const description =
    state === "installed" ? t.installInstalled : state === "ios" ? t.installIos : state === "prompt" ? t.installDescription : t.installUnavailable;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-ink">{t.installTitle}</h2>
          <p className="text-sm text-ink-3">{description}</p>
        </div>
        {state === "prompt" && (
          <Button type="button" onClick={() => void promptInstall()}>
            {t.installButton}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
