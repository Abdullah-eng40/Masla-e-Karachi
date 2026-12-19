"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button, Card, CardContent, Icon, buttonBase, buttonSizes, buttonVariants, cn } from "@/components/ui";
import StatusBadge from "@/components/complaint/StatusBadge";
import { saveOwnVote } from "@/components/complaint/own-votes";
import { useTurnstile } from "@/components/complaint/useTurnstile";
import type { ComplaintStatus } from "@/components/complaint/types";
import { formatMessage, getMessages } from "@/messages";
import type { NearbyComplaint } from "@/lib/nearby";

export interface NearbyComplaintsProps {
  complaints: NearbyComplaint[];
  locale: "en" | "ur";
  /** "No, this is a different problem": go on with the normal report. */
  onContinue: () => void;
  /** After joining an existing report: start a fresh report. */
  onReportAnother: () => void;
  className?: string;
}

/**
 * "Is this the same problem?". Shown between the location and photo steps when
 * open reports of the same category are close by. The citizen either joins one of them
 * ("I am affected too", anonymous, counted once - the same vote as on the complaint page)
 * or says it is a different problem and continues. Only public data is shown.
 */
export default function NearbyComplaints({
  complaints,
  locale,
  onContinue,
  onReportAnother,
  className,
}: NearbyComplaintsProps) {
  const messages = getMessages(locale);
  const t = messages.report;
  const c = messages.complaint;

  const captcha = useTurnstile();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [joinedId, setJoinedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function join(id: string) {
    if (pendingId || !captcha.ready) return;
    setPendingId(id);
    setError(null);
    try {
      const res = await fetch("/api/affected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complaintId: id, vote: "affected", turnstileToken: captcha.consume() }),
      });
      if (!res.ok) {
        setError(
          res.status === 429
            ? c.voteRateLimit
            : res.status === 404 || res.status === 409
              ? c.voteNotFound
              : res.status === 403
                ? t.errCaptcha
                : c.affectedError
        );
        return;
      }
      saveOwnVote(id, { affected: true });
      setJoinedId(id);
    } catch {
      setError(c.affectedError);
    } finally {
      setPendingId(null);
    }
  }

  if (joinedId) {
    return (
      <div
        role="status"
        className={cn("flex flex-col gap-4 rounded-2xl border border-neon/30 bg-neon/5 p-5 motion-safe:animate-fade-in", className)}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink"
            aria-hidden="true"
          >
            <Icon name="check-circle" size={22} />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-ink">{t.nearbyJoinedTitle}</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.nearbyJoinedNote}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={`/${locale}/complaint/${joinedId}`} className={cn(buttonBase, buttonVariants.primary, buttonSizes.md)}>
            {t.nearbyViewReport}
            <Icon name="arrow-right" size={18} mirror />
          </Link>
          <Button type="button" variant="ghost" onClick={onReportAnother}>
            {t.reportAnother}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div>
        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.nearbyTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.nearbyIntro}</p>
      </div>

      <ul className="flex flex-col gap-3">
        {complaints.map((item) => {
          const statusLabel = (messages.status as Record<string, string>)[item.status];
          const busy = pendingId === item.id;
          return (
            <li key={item.id}>
              <Card className="bg-surface-2/60">
                <CardContent className="flex flex-col gap-4 p-4">
                  <div className="flex gap-3">
                    {item.photoUrl && (
                      <div className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-xl border border-line bg-surface-2">
                        <Image src={item.photoUrl} alt="" fill sizes="80px" className="object-cover" />
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={item.status as ComplaintStatus} />
                        <span className="inline-flex items-center gap-1 text-xs text-ink-3">
                          <Icon name="map-pin" size={13} />
                          {formatMessage(t.nearbyDistance, { meters: item.distanceM })}
                        </span>
                      </div>
                      {item.snippet && <p className="text-sm leading-relaxed text-ink">{item.snippet}</p>}
                      <p className="text-xs text-ink-3">
                        {[item.areaName, item.townName].filter(Boolean).join(", ")}
                        {item.affectedCount > 0 && ` \u00B7 ${formatMessage(c.affectedShort, { count: item.affectedCount })}`}
                      </p>
                      {statusLabel && <span className="sr-only">{statusLabel}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button type="button" variant="primary" size="sm" loading={busy} disabled={pendingId !== null || !captcha.ready} onClick={() => join(item.id)}>
                      {t.nearbyJoin}
                    </Button>
                    <Link
                      href={`/${locale}/complaint/${item.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-underline inline-flex items-center gap-1.5 text-sm font-medium text-neon"
                    >
                      {t.nearbyViewReport}
                      <Icon name="external-link" size={14} />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      {captcha.widget}
      {captcha.mode === "blocked" && <p className="text-xs text-danger">{t.captchaMissingProd}</p>}
      {captcha.failed && <p className="text-xs text-danger">{t.captchaFailed}</p>}

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
        >
          <Icon name="alert-triangle" size={18} className="mt-1" />
          <span>{error}</span>
        </p>
      )}

      <div className="border-t border-line/60 pt-5">
        <Button type="button" variant="outline" onClick={onContinue} disabled={pendingId !== null}>
          {t.nearbyDifferent}
        </Button>
        <p className="mt-2 text-xs text-ink-3">{t.nearbyDifferentHint}</p>
      </div>
    </div>
  );
}
