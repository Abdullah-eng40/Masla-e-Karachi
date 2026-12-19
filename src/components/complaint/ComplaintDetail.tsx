"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card, CardContent, CategoryIcon, Icon } from "@/components/ui";
import { Reveal } from "@/components/motion";
import { getLocaleFromPathname } from "@/components/layout/locale";
import { CATEGORIES } from "@/components/report/CategoryStep";
import { formatDate } from "@/app/_lib/format";
import { formatMessage, getMessages } from "@/messages";
import type { Complaint } from "./types";
import {
  canMarkAsFixed,
  canVoteAffected,
  formatDaysAgo,
  getCategoryLabel,
  getConfirmVoteMode,
  isResolvedStatus,
} from "./types";
import { saveOwnVote } from "./own-votes";
import StatusBadge from "./StatusBadge";
import StatusTimeline from "./StatusTimeline";
import BeforeAfterPhotos from "./BeforeAfterPhotos";
import VoteButtons from "./VoteButtons";
import AffectedButton from "./AffectedButton";
import MarkAsFixedButton from "./MarkAsFixedButton";
import ClaimWorkButton from "./ClaimWorkButton";
import ReportPhotoButton from "./ReportPhotoButton";
import HelperBadge from "@/components/helpers/HelperBadge";
import ShareButtons from "./ShareButtons";

export interface ComplaintDetailProps {
  complaint: Complaint;
}

/** Small icon + title row used at the top of each card. */
function CardTitleRow({ icon, title }: { icon: Parameters<typeof Icon>[0]["name"]; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
    </div>
  );
}

/** Puts a node (the helper badge) where "{name}" stands in a sentence. Works for left-to-right and right-to-left text. */
function withHelper(template: string, node: ReactNode): ReactNode {
  const [before, ...rest] = template.split("{name}");
  if (rest.length === 0) return template;
  return (
    <>
      {before}
      {node}
      {rest.join("{name}")}
    </>
  );
}

/** Whole days left until an ISO date (rounded up). 0 or less means the time is up. */
function daysLeft(isoDate: string): number {
  const ms = new Date(isoDate).getTime() - Date.now();
  return Number.isNaN(ms) ? 0 : Math.ceil(ms / (1000 * 60 * 60 * 24));
}

/**
 * Complaint detail page. Shows one complaint in full: photo(s), category,
 * location, responsible authority and status, plus the two community flows:
 * "Mark as Fixed" and the yes/no confirmation vote.
 *
 * Layout: a main column (media, outcome, vote, details, location) and a side
 * column (status tracker, authority, community impact, actions). On phones the
 * two stack, main column first.
 *
 * The reporter's identity is never shown: a complaint has no name, phone or
 * email attached anywhere in this data shape.
 */
export default function ComplaintDetail({ complaint: initialComplaint }: ComplaintDetailProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const t = m.complaint;
  const [complaint, setComplaint] = useState(initialComplaint);

  const category = CATEGORIES.find((c) => c.id === complaint.category);
  const categoryLabel = getCategoryLabel(complaint.category, locale);
  const isSensitive = category?.sensitive === true;
  const resolved = isResolvedStatus(complaint.status);
  const confirmMode = getConfirmVoteMode(complaint.status);
  const hasDescription = !isSensitive && complaint.description.trim() !== "";
  const authorityName = isUrdu ? complaint.authority.nameUr : complaint.authority.nameEn;

  // A claim banner never shows on a sensitive complaint (privacy promise), whatever the API sent.
  const activeClaim = !isSensitive ? (complaint.activeClaim ?? null) : null;
  const solvedBy = !isSensitive && complaint.status === "resolved_community" ? (complaint.solvedBy ?? null) : null;
  const claimOpen = canMarkAsFixed(complaint.status);
  const claimDaysLeft = activeClaim && claimOpen ? daysLeft(activeClaim.expiresAt) : 0;

  /** Reloads the complaint so the banner shows the helper's public name (the API never sends ids or tokens). */
  async function refreshHelperInfo() {
    try {
      const res = await fetch(`/api/complaints/${encodeURIComponent(complaint.id)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { complaint?: Pick<Complaint, "activeClaim" | "solvedBy"> };
      if (!data.complaint) return;
      const fresh = data.complaint;
      setComplaint((prev) => ({ ...prev, activeClaim: fresh.activeClaim ?? null, solvedBy: fresh.solvedBy ?? null }));
    } catch {
      // The claim itself is saved; the banner will show on the next page load.
    }
  }

  function handleFixedClaimSubmitted(afterPhotoUrl: string, info?: { asHelper: boolean }) {
    // A new claim starts a new round: forget the visitor's old yes/no and show fresh counts.
    saveOwnVote(complaint.id, { confirm: null });
    setComplaint((prev) => ({
      ...prev,
      afterPhotoUrl,
      status: "citizen_fix_pending_verification",
      votes: { yes: 0, no: 0, userVote: null },
      // Until the community decides nobody is "solved by" this complaint.
      solvedBy: null,
    }));
    if (info?.asHelper) void refreshHelperInfo();
  }

  return (
    <article className="flex flex-col gap-8">
      {/* ------------------------------------------------------------ Header */}
      <header className="flex flex-col gap-5 motion-safe:animate-fade-up">
        <Link
          href={`/${locale}/feed`}
          className="link-underline inline-flex w-fit items-center gap-2 text-sm font-medium text-ink-2 transition-colors hover:text-neon"
        >
          <Icon name="arrow-left" size={16} mirror />
          {t.back}
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            {category && (
              <span
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface-3 text-ink"
                aria-hidden="true"
              >
                <CategoryIcon id={category.id} size={28} />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-[length:var(--text-h2)] text-ink">
                {categoryLabel}
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="map-pin" size={16} className="text-ink-3" />
                  {complaint.areaName}
                  {complaint.townName && !isSensitive ? ` · ${complaint.townName}` : ""}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="clock" size={16} className="text-ink-3" />
                  {formatDaysAgo(complaint.createdAt, isUrdu)}
                </span>
              </p>
            </div>
          </div>
          <StatusBadge status={complaint.status} className="w-fit px-3.5 py-1.5 text-sm" />
        </div>
      </header>

      {complaint.isDuplicateOf && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-surface-1 px-4 py-3 text-sm text-ink-2">
          <Icon name="info" size={18} className="shrink-0 text-neon" />
          <span>{t.duplicateNotice}</span>
          <Link
            href={`/${locale}/complaint/${encodeURIComponent(complaint.isDuplicateOf)}`}
            className="link-underline font-semibold text-neon"
          >
            {t.duplicateLink}
          </Link>
        </div>
      )}

      {/* Verified helper working on it (or whose fix the community is still checking). Same look for every helper type. */}
      {activeClaim && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-neon/30 bg-neon/5 px-4 py-3 text-sm text-ink-2"
        >
          <Icon name="shield-check" size={18} className="shrink-0 text-neon" />
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            {withHelper(
              complaint.status === "citizen_fix_pending_verification" ? t.claimedBy : t.workingOnIt,
              <HelperBadge helper={activeClaim.helper} locale={locale} />
            )}
          </span>
          {claimDaysLeft > 0 && (
            <span className="text-ink-3 tabular">
              {claimDaysLeft === 1 ? t.claimDaysLeftOne : formatMessage(t.claimDaysLeft, { count: claimDaysLeft })}
            </span>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem] xl:gap-8">
        {/* ------------------------------------------------------ Main column */}
        <div className="flex min-w-0 flex-col gap-6">
          {/* Photo(s). Sensitive reports never render media, even if the API sent a URL. */}
          {isSensitive ? (
            <Card accent="red">
              <CardContent className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-danger/40 bg-danger/10 text-danger" aria-hidden="true">
                  <Icon name="lock" size={24} />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-ink">{t.sensitiveTitle}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.sensitiveMedia}</p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <BeforeAfterPhotos
              beforePhotoUrl={complaint.photoUrl}
              beforeVideoUrl={complaint.videoUrl}
              afterPhotoUrl={complaint.afterPhotoUrl}
            />
          )}

          {/* Outcome: who resolved it */}
          {resolved && (
            <Reveal>
              <Card accent="green">
                <CardContent className="flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-lime text-on-lime" aria-hidden="true">
                    <Icon name="check-circle" size={26} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-semibold leading-snug text-ink">
                      {complaint.resolvedBy === "department"
                        ? formatMessage(t.resolvedByDept, { authority: complaint.authority.shortName })
                        : solvedBy
                          ? withHelper(t.solvedBy, <HelperBadge helper={solvedBy} locale={locale} />)
                          : t.resolvedByCommunity}
                    </p>
                    {complaint.resolvedBy !== "department" && (
                      <p className="mt-1 text-sm leading-relaxed text-ink-3">{t.resolvedCommunityNote}</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            </Reveal>
          )}

          {/* Community vote: confirms a citizen "fixed" claim, or says "still there" after a department "resolved" */}
          {confirmMode && (
            <Reveal>
              <VoteButtons
                key={`${complaint.status}:${complaint.afterPhotoUrl ?? ""}`}
                complaintId={complaint.id}
                votes={complaint.votes}
                mode={confirmMode}
              />
            </Reveal>
          )}

          {/* Description - hidden for sensitive reports and when the API withheld it */}
          {hasDescription && (
            <Reveal>
              <Card>
                <CardContent className="flex flex-col gap-4">
                  <CardTitleRow icon="file-text" title={t.details} />
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-2 sm:text-base">{complaint.description}</p>
                </CardContent>
              </Card>
            </Reveal>
          )}

          {/* Location */}
          <Reveal>
            <Card>
              <CardContent className="flex flex-col gap-4">
                <CardTitleRow icon="map-pin" title={t.location} />
                {isSensitive ? (
                  <p className="text-sm leading-relaxed text-ink-2">{t.locationPrivate}</p>
                ) : (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-ink">{complaint.areaName}</p>
                      {complaint.townName && <p className="mt-0.5 text-sm text-ink-2">{complaint.townName}</p>}
                      <p className="mt-2 font-mono text-xs text-ink-3" dir="ltr" aria-label={t.coordinates}>
                        {complaint.latitude.toFixed(5)}, {complaint.longitude.toFixed(5)}
                      </p>
                    </div>
                    <a
                      href={`https://www.google.com/maps?q=${complaint.latitude},${complaint.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-line px-5 text-[15px] font-semibold text-ink transition-[border-color,color,background-color] duration-200 hover:border-[var(--card-border-hover)] hover:bg-surface-3 sm:w-auto"
                    >
                      <Icon name="external-link" size={18} />
                      {m.common.viewOnMap}
                    </a>
                  </div>
                )}
              </CardContent>
            </Card>
          </Reveal>
        </div>

        {/* ------------------------------------------------------ Side column */}
        <aside className="flex min-w-0 flex-col gap-4">
          {/* Status tracker */}
          <Reveal>
            <Card>
              <CardContent className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-ink">{t.statusTitle}</h2>
                  <StatusBadge status={complaint.status} />
                </div>
                <StatusTimeline
                  status={complaint.status}
                  labels={{
                    reported: t.timelineReported,
                    inProgress: t.timelineInProgress,
                    resolved: t.timelineResolved,
                    verifying: t.timelineVerifying,
                    reopened: t.timelineReopened,
                  }}
                  reportedOn={formatDate(complaint.createdAt, locale)}
                  notes={{ verifying: t.verifyingNote, reopened: t.reopenedNote }}
                />
                <dl className="grid grid-cols-2 gap-3 border-t border-line/60 pt-4 text-sm">
                  <div>
                    <dt className="text-xs text-ink-3">{t.reportedOn}</dt>
                    <dd className="mt-0.5 font-medium text-ink tabular">{formatDate(complaint.createdAt, locale)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-ink-3">{t.lastUpdated}</dt>
                    <dd className="mt-0.5 font-medium text-ink tabular">{formatDate(complaint.updatedAt, locale)}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </Reveal>

          {/* Responsible authority */}
          <Reveal>
            <Card>
              <CardContent className="flex flex-col gap-4">
                <CardTitleRow icon="building" title={t.authority} />
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-snug text-ink">{authorityName}</p>
                  <p className="mt-1 inline-flex rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-xs text-ink-2" dir="ltr">
                    {complaint.authority.shortName}
                  </p>
                </div>
                {/* Why this authority: only the public facts already on the page; never shown for sensitive reports. */}
                {!isSensitive && (
                  <p className="text-sm leading-relaxed text-ink-2">
                    {formatMessage(t.responsibleWhy, {
                      category: categoryLabel,
                      place: complaint.townName || complaint.areaName,
                      authority: authorityName,
                    })}
                  </p>
                )}
                <Link
                  href={`/${locale}/authorities/${encodeURIComponent(complaint.authority.slug)}`}
                  className="link-underline inline-flex w-fit items-center gap-2 text-sm font-semibold text-neon"
                >
                  {t.authorityView}
                  <Icon name="arrow-right" size={16} mirror />
                </Link>
              </CardContent>
            </Card>
          </Reveal>

          {/* "I am affected too" */}
          {canVoteAffected(complaint.status) && (
            <Reveal>
              <Card>
                <CardContent className="flex flex-col gap-4">
                  <h2 className="tracking-overline text-xs font-semibold text-ink-3">{t.impactTitle}</h2>
                  <AffectedButton
                    complaintId={complaint.id}
                    initialCount={complaint.affectedCount}
                    serverAffected={complaint.userAffected}
                  />
                </CardContent>
              </Card>
            </Reveal>
          )}

          {/* Anyone can claim it is fixed, department or not */}
          {canMarkAsFixed(complaint.status) && (
            <Reveal>
              <Card>
                <CardContent className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed text-ink-2">{t.markFixedHint}</p>
                  {/* Verified helpers only; hidden while someone else is already working on it and on sensitive reports. */}
                  {!isSensitive && !activeClaim && (
                    <ClaimWorkButton complaintId={complaint.id} onClaimed={() => void refreshHelperInfo()} />
                  )}
                  <MarkAsFixedButton complaintId={complaint.id} onSubmitted={handleFixedClaimSubmitted} />
                </CardContent>
              </Card>
            </Reveal>
          )}

          {/* P20: WhatsApp / copy link / native share. Sensitive reports share a generic message only. */}
          <Reveal>
            <ShareButtons
              complaintId={complaint.id}
              categoryLabelEn={category?.labelEn ?? complaint.category}
              categoryLabelUr={category?.labelUr ?? complaint.category}
              areaName={complaint.areaName}
              isSensitive={isSensitive}
            />
          </Reveal>

          {/* Anyone can say the photo looks fake / edited / from somewhere else. Not for sensitive reports: they show no photo. */}
          {!isSensitive && <ReportPhotoButton complaintId={complaint.id} />}

          {/* Anyone can report a wrong/false complaint (prefilled contact form) */}
          <Link
            href={`/${locale}/contact?type=false&complaint=${encodeURIComponent(complaint.id)}`}
            className="inline-flex items-start gap-2 px-1 text-xs leading-relaxed text-ink-3 transition-colors hover:text-danger"
          >
            <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
            <span className="link-underline">{t.reportFalse}</span>
          </Link>
        </aside>
      </div>
    </article>
  );
}
