"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button, Card, CardContent, Icon, cn } from "@/components/ui";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { getMessages } from "@/messages";
import { isDeviceSaveEnabled, saveTrackingCode } from "./savedCodes";

export interface TrackingCodeDisplayProps {
  /** The code returned by the server after it saved the report. Never generate one in the browser. */
  code: string;
  onReportAnother?: () => void;
  className?: string;
}

/**
 * Shown once, right after the server confirmed the report. This code is the
 * only thing that ties the reporter to their complaint - the server only
 * ever stores its hash - so this screen makes sure the person keeps it.
 * The code is also added to this browser's "My Complaints" list.
 */
export default function TrackingCodeDisplay({ code, onReportAnother, className }: TrackingCodeDisplayProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = getLocaleFromPathname(pathname);
  const m = getMessages(locale);
  const t = m.report;
  const [copied, setCopied] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "failed" | "off" | null>(null);

  // Save this code in the browser (localStorage) for the My Complaints page.
  useEffect(() => {
    const off = !isDeviceSaveEnabled();
    const ok = !off && saveTrackingCode(code);
    // Deferred so the state update does not run synchronously inside the effect.
    const timer = window.setTimeout(() => setSaveState(off ? "off" : ok ? "saved" : "failed"), 0);
    return () => window.clearTimeout(timer);
  }, [code]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        // Fallback for browsers/contexts without the async Clipboard API.
        const textarea = document.createElement("textarea");
        textarea.value = code;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleTrack = () => {
    router.push(`/${locale}/track?code=${encodeURIComponent(code)}`);
  };

  return (
    <Card accent="teal" className={cn("mx-auto w-full max-w-lg text-center", className)}>
      <CardContent className="flex flex-col items-center gap-5 px-5 py-8 sm:px-8 sm:py-10">
        <span
          className="flex h-16 w-16 items-center justify-center rounded-[var(--radius-card)] border border-ink bg-transparent text-ink"
          aria-hidden="true"
        >
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path className="draw-check" d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>

        <div>
          <h2 className="heading-2 text-ink">{t.submitted}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{t.codeNote}</p>
        </div>

        <div className="w-full rounded-[var(--radius-panel)] bg-lime px-4 py-6 text-on-lime">
          <p className="eyebrow mb-2 !text-on-lime/70">{t.codeLabel}</p>
          <span dir="ltr" className="block select-all break-all font-mono text-2xl font-bold tracking-wider text-on-lime sm:text-3xl">
            {code}
          </span>
        </div>

        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <Button type="button" variant="outline" fullWidth onClick={handleCopy}>
            <Icon name={copied ? "check" : "copy"} size={18} />
            {copied ? m.common.copied : t.copyCode}
          </Button>
          <Button type="button" variant="outline" fullWidth onClick={handleTrack}>
            <Icon name="search" size={18} />
            {t.trackThis}
          </Button>
        </div>

        {/* Why the report is not in the Feed yet (masla 8): every new report waits for a moderator (status pending_review). */}
        <div
          role="note"
          data-testid="pending-review-notice"
          className="card-filled flex w-full items-start gap-2.5 p-3 text-start"
        >
          <Icon name="clock" size={18} className="mt-0.5 shrink-0 text-ink-2" />
          <div className="min-w-0 break-words">
            <p className="text-sm font-semibold leading-snug text-ink">{t.pendingReviewTitle}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2 sm:text-sm">{t.pendingReviewNotice}</p>
          </div>
        </div>

        <p className="flex w-full items-start gap-2.5 rounded-[var(--radius-card)] border border-warn/30 bg-warn/10 p-3 text-start text-xs leading-relaxed text-warn">
          <Icon name="alert-triangle" size={16} className="mt-0.5" />
          <span>{t.codeTip}</span>
        </p>

        {saveState === "saved" && (
          <p className="flex items-start gap-2 text-start text-xs leading-relaxed text-ink-2">
            <Icon name="check-circle" size={16} className="mt-0.5 text-ink" />
            <span>{t.savedOnDevice}</span>
          </p>
        )}
        {saveState === "off" && <p className="text-start text-xs leading-relaxed text-ink-3">{t.notSavedByChoice}</p>}
        {saveState === "failed" && (
          <p role="alert" className="text-start text-xs leading-relaxed text-danger">
            {t.saveFailed}
          </p>
        )}

        {onReportAnother && (
          <Button type="button" variant="ghost" onClick={onReportAnother}>
            <Icon name="plus" size={18} />
            {t.reportAnother}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
