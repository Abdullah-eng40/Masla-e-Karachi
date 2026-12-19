"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Button, Card, CardContent, Icon } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";
import { buildShareContent, buildShareLinks, copyText, getBaseUrl, getEnvSiteUrl } from "./share-links";

export interface ShareButtonsProps {
  complaintId: string;
  /** English / Urdu category names, used inside the prefilled message. */
  categoryLabelEn: string;
  categoryLabelUr: string;
  /** Area name for the message, e.g. "Gulshan-e-Iqbal, Block 13-D". */
  areaName: string;
  /**
   * Sensitive reports get a generic message: no category, no area. The
   * shared text must never hint at what the report is about.
   */
  isSensitive?: boolean;
}

/** Native share sheet exists on most phones. Server render + hydration assume "no". */
function subscribeNever(): () => void {
  return () => {};
}
function getCanNativeShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}
function getCanNativeShareOnServer(): boolean {
  return false;
}

/**
 * "Share this problem" card for the Complaint Detail page (P20).
 *  - WhatsApp: opens wa.me with a bilingual (English + Urdu) prefilled message
 *  - Copy link: Clipboard API with a fallback for old browsers
 *  - Share...: the phone's native share sheet, only shown where the browser has one
 *
 * The link always points at the SAME language the visitor is reading. Nothing
 * here touches the reporter's identity (there is none) and, for sensitive
 * reports, the message carries no category, area or description.
 */
export default function ShareButtons({
  complaintId,
  categoryLabelEn,
  categoryLabelUr,
  areaName,
  isSensitive = false,
}: ShareButtonsProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale).complaint;

  const canNativeShare = useSyncExternalStore(subscribeNever, getCanNativeShare, getCanNativeShareOnServer);
  const baseUrl = useSyncExternalStore(subscribeNever, getBaseUrl, getEnvSiteUrl);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  function buildShare() {
    return buildShareContent({ baseUrl, locale, complaintId, categoryLabelEn, categoryLabelUr, areaName, isSensitive });
  }

  const whatsappHref = buildShareLinks(buildShare()).whatsapp;

  function flashCopyState(next: "copied" | "failed") {
    setCopyState(next);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopyState("idle"), 2500);
  }

  async function handleCopy() {
    const ok = await copyText(buildShare().url);
    flashCopyState(ok ? "copied" : "failed");
  }

  async function handleNativeShare() {
    const { url, lineEn, lineUr } = buildShare();
    try {
      // The link goes in the `url` field only, so apps do not show it twice.
      await navigator.share({ title: "Masla-e-Karachi", text: `${lineEn}\n${lineUr}`, url });
    } catch {
      // The visitor closed the share sheet (AbortError) or it is not allowed: nothing to do.
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
            <Icon name="share" size={20} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">{t.shareTitle}</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.shareHint}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-transparent bg-lime px-5 text-[15px] font-semibold text-on-lime transition-[background-color,box-shadow,transform] duration-200 hover:bg-lime-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon motion-safe:active:scale-[0.98]"
          >
            <Icon name="send" size={18} mirror />
            {t.shareWhatsApp}
          </a>

          <div className={canNativeShare ? "grid grid-cols-2 gap-2" : "grid grid-cols-1 gap-2"}>
            <Button type="button" variant="outline" onClick={handleCopy} fullWidth>
              <Icon name={copyState === "copied" ? "check" : "copy"} size={18} />
              {copyState === "copied" ? t.shareCopied : t.shareCopy}
            </Button>

            {canNativeShare && (
              <Button type="button" variant="outline" onClick={handleNativeShare} fullWidth>
                <Icon name="share" size={18} />
                {t.shareNative}
              </Button>
            )}
          </div>
        </div>

        <p aria-live="polite" role="status" className="min-h-4 text-xs text-danger">
          {copyState === "failed" ? t.shareCopyFailed : ""}
        </p>
      </CardContent>
    </Card>
  );
}
