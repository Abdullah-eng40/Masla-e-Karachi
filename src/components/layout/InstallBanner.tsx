"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, buttonBase, buttonSizes, buttonVariants, cn } from "@/components/ui";
import { getMessages } from "@/messages";
import { getLocaleFromPathname } from "./locale";
import {
  dismissBanner,
  getBannerDismissed,
  getBannerDismissedOnServer,
  getInAppBrowser,
  getInAppBrowserOnServer,
  getInstallState,
  getInstallStateOnServer,
  promptInstall,
  subscribeInstall,
} from "./pwa-install";

/**
 * Small bottom sheet that offers the app, on phones only. It appears a few seconds after the page opens, sits above the
 * bottom navigation, and after "Not now" does not come back for 7 days. It never shows when the app is already installed,
 * on the staff pages, on the /app page itself, or when this browser cannot install and is not a chat app's browser.
 */
export default function InstallBanner() {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale);
  const state = useSyncExternalStore(subscribeInstall, getInstallState, getInstallStateOnServer);
  const inApp = useSyncExternalStore(subscribeInstall, getInAppBrowser, getInAppBrowserOnServer);
  const dismissed = useSyncExternalStore(subscribeInstall, getBannerDismissed, getBannerDismissedOnServer);

  const staff = /^\/(?:en|ur)\/(?:admin|official)(?:\/|$)/.test(pathname ?? "");
  const onAppPage = /^\/(?:en|ur)\/app\/?$/.test(pathname ?? "");
  const actionable = state === "prompt" || state === "ios" || (inApp && state !== "installed");
  if (dismissed || staff || onAppPage || !actionable) return null;

  const base = `/${locale}`;
  const direct = state === "prompt" && !inApp;

  return (
    <aside
      aria-label={t.pwa.bannerTitle}
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.5rem)] z-40 mx-auto max-w-md rounded-[var(--radius-card)] border border-[var(--card-border-hover)] bg-surface-2 p-4 motion-safe:animate-fade-up lg:hidden"
      style={{ animationDelay: "2500ms" }}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
          <Icon name="download" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{inApp ? t.pwa.inAppBannerTitle : t.pwa.bannerTitle}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{inApp ? t.pwa.inAppBannerText : t.pwa.bannerText}</p>
        </div>
        <button
          type="button"
          onClick={dismissBanner}
          aria-label={t.pwa.bannerClose}
          className="-m-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] text-ink-3 transition-colors hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
        >
          <Icon name="close" size={20} />
        </button>
      </div>
      {!inApp && (
        <div className="mt-3 flex gap-2">
          {direct ? (
            <button
              type="button"
              onClick={() => {
                void promptInstall();
                dismissBanner();
              }}
              className={cn(buttonBase, buttonVariants.primary, buttonSizes.sm, "flex-1")}
            >
              {t.pwa.getApp}
            </button>
          ) : (
            <Link href={`${base}/app#ios-guide`} onClick={dismissBanner} className={cn(buttonBase, buttonVariants.primary, buttonSizes.sm, "flex-1")}>
              {t.pwa.bannerHow}
            </Link>
          )}
          <button type="button" onClick={dismissBanner} className={cn(buttonBase, buttonVariants.ghost, buttonSizes.sm)}>
            {t.pwa.bannerClose}
          </button>
        </div>
      )}
    </aside>
  );
}
