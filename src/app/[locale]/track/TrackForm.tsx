"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CategoryIcon, Icon, cn, type IconName } from "@/components/ui";
import { Skeleton } from "@/components/motion";
import { STATUS_META, getCategoryLabel, getStatusLabel, type ComplaintStatus } from "@/components/complaint/types";
import {
  SAVED_CODES_EVENT,
  TRACKING_CODE_PATTERN,
  parseSavedCodes,
  readSavedCodesRaw,
  saveTrackingCode,
} from "@/components/report/savedCodes";
import { formatMessage, getMessages } from "@/messages";
import { formatDate } from "../../_lib/format";
import TrackIdlePanel from "./TrackIdlePanel";

interface TimelineEntry {
  status: string;
  note: string | null;
  created_at: string;
}

interface TrackedComplaint {
  id: string;
  category: string;
  status: string;
  areaName: string;
  townName: string;
  photoUrl: string | null;
  afterPhotoUrl: string | null;
  authority: { name_en: string; name_ur: string; short_name: string } | null;
  createdAt: string;
  updatedAt: string;
  timeline: TimelineEntry[];
}

interface TrackFormProps {
  locale: "en" | "ur";
  initialCode?: string;
}

type TrackMessages = ReturnType<typeof getMessages>["track"];
type LookupError = "invalid" | "notFound" | "rateLimited" | "network" | "server";
type StageState = "done" | "current" | "upcoming" | "alert";

/* ------------------------------------------------------------------ helpers */

/**
 * Turns whatever the person typed or pasted into MEK-XXXX-XX.
 * Typing only the last six characters works too: the MEK prefix is added for them.
 */
function formatCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cleaned) return "";
  const withPrefix = cleaned.startsWith("MEK") || "MEK".startsWith(cleaned) ? cleaned : `MEK${cleaned}`;
  const trimmed = withPrefix.slice(0, 9);
  return [trimmed.slice(0, 3), trimmed.slice(3, 7), trimmed.slice(7, 9)].filter(Boolean).join("-");
}

function subscribeSaved(callback: () => void) {
  window.addEventListener(SAVED_CODES_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SAVED_CODES_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function errorKind(status: number, code: string | undefined): LookupError {
  if (code === "NOT_FOUND" || status === 404) return "notFound";
  if (code === "RATE_LIMITED" || status === 429) return "rateLimited";
  if (code === "INVALID_CODE" || status === 400) return "invalid";
  return "server";
}

/** The three visible stages for a status. `null` means there is no progress to show (rejected). */
function stagesFor(status: string, t: TrackMessages): { label: string; state: StageState }[] | null {
  switch (status) {
    case "rejected":
      return null;
    case "pending_review":
      return [
        { label: t.stageReview, state: "current" },
        { label: t.stageInProgress, state: "upcoming" },
        { label: t.stageResolved, state: "upcoming" },
      ];
    case "in_progress":
      return [
        { label: t.stageReported, state: "done" },
        { label: t.stageInProgress, state: "current" },
        { label: t.stageResolved, state: "upcoming" },
      ];
    case "citizen_fix_pending_verification":
      return [
        { label: t.stageReported, state: "done" },
        { label: t.stageInProgress, state: "done" },
        { label: t.stageVerifying, state: "current" },
      ];
    case "resolved_department":
    case "resolved_community":
      return [
        { label: t.stageReported, state: "done" },
        { label: t.stageInProgress, state: "done" },
        { label: t.stageResolved, state: "done" },
      ];
    case "reopened":
      return [
        { label: t.stageReported, state: "done" },
        { label: t.stageReopened, state: "alert" },
        { label: t.stageResolved, state: "upcoming" },
      ];
    default:
      return [
        { label: t.stageReported, state: "current" },
        { label: t.stageInProgress, state: "upcoming" },
        { label: t.stageResolved, state: "upcoming" },
      ];
  }
}

/* --------------------------------------------------------------- small parts */

const dotStyle: Record<StageState, string> = {
  done: "border-ink bg-ink text-bg",
  current: "border-neon bg-surface-1 text-neon motion-safe:animate-pulse-ring",
  alert: "border-danger bg-surface-1 text-danger",
  upcoming: "border-line bg-surface-1 text-ink-3",
};

/** Horizontal Reported / In progress / Resolved tracker. Every stage has a label and its own icon, so colour is never the only signal. */
function StageRail({ stages, label, muted = false }: { stages: { label: string; state: StageState }[]; label: string; muted?: boolean }) {
  return (
    <ol className={cn("grid grid-cols-3", muted && "opacity-50")} aria-label={label}>
      {stages.map((stage, index) => {
        const isLast = index === stages.length - 1;
        return (
          <li
            key={`${stage.label}-${index}`}
            className="relative flex flex-col items-center gap-2.5 text-center"
            aria-current={stage.state === "current" || stage.state === "alert" ? "step" : undefined}
          >
            {!isLast && (
              <span
                className={cn(
                  "absolute top-4 h-0.5 w-[calc(100%-2.5rem)] -translate-y-1/2 rounded-full transition-colors duration-500 start-[calc(50%+1.25rem)]",
                  stage.state === "done" ? "bg-neon/80" : "bg-line/70"
                )}
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                "relative flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors duration-500",
                dotStyle[stage.state]
              )}
              aria-hidden="true"
            >
              {stage.state === "done" ? (
                <Icon name="check" size={16} />
              ) : stage.state === "alert" ? (
                <Icon name="alert-triangle" size={15} />
              ) : (
                <span className={cn("h-2 w-2 rounded-full", stage.state === "current" ? "bg-neon" : "bg-line")} />
              )}
            </span>
            <span
              className={cn(
                "px-1 text-xs font-semibold leading-snug sm:text-sm",
                stage.state === "upcoming" ? "text-ink-3" : stage.state === "alert" ? "text-danger" : "text-ink"
              )}
            >
              {stage.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Notice({ tone, icon, children }: { tone: "warn" | "danger" | "neon"; icon: IconName; children: ReactNode }) {
  const styles = {
    warn: "border-warn/30 bg-warn/10 text-warn",
    danger: "border-danger/30 bg-danger/10 text-danger",
    neon: "border-neon/30 bg-neon/10 text-ink",
  } as const;
  return (
    <p className={cn("flex items-start gap-2.5 rounded-xl border p-3.5 text-sm leading-relaxed", styles[tone])}>
      <Icon name={icon} size={18} className={cn("mt-0.5", tone === "neon" && "text-neon")} />
      <span>{children}</span>
    </p>
  );
}

function DetailItem({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line/60 bg-surface-2/50 p-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <div className="min-w-0">
        <dt className="tracking-overline text-xs font-semibold text-ink-3">{label}</dt>
        <dd className="mt-0.5 text-sm font-medium leading-snug text-ink">{children}</dd>
      </div>
    </div>
  );
}

function ResultSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="card-surface flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-3.5 w-2/3" />
        </div>
        <Skeleton className="h-7 w-24 rounded-full" />
      </div>
      <Skeleton className="h-14 w-full rounded-xl" />
      <div className="grid grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col items-center gap-3">
            <Skeleton variant="circle" className="h-8 w-8" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
      <Skeleton className="aspect-video w-full rounded-xl" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/* ----------------------------------------------------------------- main form */

/** Page 6: tracking-code lookup. Calls POST /api/track and shows the status, progress and activity log. */
export default function TrackForm({ locale, initialCode = "" }: TrackFormProps) {
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const t = m.track;

  const [code, setCode] = useState(() => formatCode(initialCode));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LookupError | null>(null);
  const [result, setResult] = useState<TrackedComplaint | null>(null);
  const [resultCode, setResultCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const autoRan = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const savedRaw = useSyncExternalStore(subscribeSaved, readSavedCodesRaw, () => "[]");
  const savedCodes = useMemo(() => parseSavedCodes(savedRaw).filter((c) => TRACKING_CODE_PATTERN.test(c)), [savedRaw]);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  const lookup = useCallback(async (rawCode: string) => {
    const value = formatCode(rawCode);
    setError(null);
    setResult(null);
    setSaveFailed(false);
    if (!TRACKING_CODE_PATTERN.test(value)) {
      setError("invalid");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; complaint?: TrackedComplaint; code?: string };
      if (!res.ok || data.ok === false || !data.complaint) {
        setError(errorKind(res.status, data.code));
        return;
      }
      setResult(data.complaint);
      setResultCode(value);
    } catch {
      setError("network");
    } finally {
      setLoading(false);
    }
  }, []);

  // ?code=MEK-XXXX-XX in the URL (from "Track this report") is looked up automatically.
  useEffect(() => {
    if (autoRan.current || !initialCode) return;
    autoRan.current = true;
    void lookup(initialCode);
  }, [initialCode, lookup]);

  // On phones the result sits below the form, so bring it into view when it arrives.
  useEffect(() => {
    if (!result || !resultRef.current) return;
    if (window.innerWidth >= 1024) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultRef.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [result]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void lookup(code);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(resultCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleSave() {
    setSaveFailed(!saveTrackingCode(resultCode));
  }

  const saved = result ? savedCodes.includes(resultCode) : false;
  const meta = result ? STATUS_META[result.status as ComplaintStatus] : null;
  const isPublic = result ? result.status !== "pending_review" && result.status !== "rejected" : false;
  const stages = result ? stagesFor(result.status, t) : null;
  const activity = result ? [...result.timeline].reverse() : [];
  const accent = result
    ? result.status === "reopened" || result.status === "rejected"
      ? "red"
      : result.status === "pending_review"
        ? "amber"
        : "teal"
    : "none";

  const errorText: Record<LookupError, string> = {
    invalid: t.errInvalid,
    notFound: t.errNotFound,
    rateLimited: t.errRateLimited,
    network: t.errNetwork,
    server: t.errServer,
  };

  const points: { icon: IconName; title: string; text: string }[] = [
    { icon: "shield-check", title: t.pointPrivateTitle, text: t.pointPrivateText },
    { icon: "user-off", title: t.pointAnonTitle, text: t.pointAnonText },
    { icon: "file-text", title: t.pointFindTitle, text: t.pointFindText },
  ];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-8">
      {/* ------------------------------------------------------------ Lookup column */}
      <div className="flex flex-col gap-5 lg:sticky lg:top-24">
        <Card accent="teal">
          <CardContent className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                <Icon name="search" size={22} />
              </span>
              <h2 className="text-lg font-semibold text-ink">{t.lookupTitle}</h2>
            </div>

            {!online && (
              <div role="status" className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 p-3.5 text-sm text-warn">
                <Icon name="wifi-off" size={18} className="mt-0.5" />
                <div>
                  <p className="font-semibold">{t.offlineTitle}</p>
                  <p className="mt-0.5 text-xs leading-relaxed">{t.offlineBody}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="track-code" className="text-sm font-medium text-ink">
                  {t.codeLabel}
                </label>
                <div dir="ltr" className="relative">
                  <Icon name="lock" size={18} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-3" />
                  <input
                    id="track-code"
                    name="code"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={code}
                    placeholder="MEK-XXXX-XX"
                    onChange={(event) => {
                      setCode(formatCode(event.target.value));
                      if (error) setError(null);
                    }}
                    aria-invalid={error === "invalid" || undefined}
                    aria-describedby={error ? "track-error" : "track-hint"}
                    className={cn(
                      "min-h-14 w-full rounded-xl border bg-surface-2 ps-11 pe-4 text-start font-mono text-lg font-semibold tracking-[0.14em] text-ink",
                      "placeholder:font-normal placeholder:tracking-[0.1em] placeholder:text-muted",
                      "transition-[border-color,box-shadow] duration-200 focus:outline-none focus:ring-[3px]",
                      error === "invalid" ? "border-danger focus:border-danger focus:ring-danger/25" : "border-line focus:border-neon focus:ring-neon/15"
                    )}
                  />
                </div>
                {!error && (
                  <p id="track-hint" className="text-xs leading-relaxed text-ink-3">
                    {t.lookupHint}
                  </p>
                )}
              </div>

              <Button type="submit" size="lg" fullWidth loading={loading}>
                {loading ? (
                  t.checking
                ) : (
                  <>
                    {t.check}
                    <Icon name="arrow-right" size={18} mirror />
                  </>
                )}
              </Button>

              {error && (
                <div
                  id="track-error"
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-sm text-danger motion-safe:animate-fade-in"
                >
                  <Icon name="alert-triangle" size={18} className="mt-0.5" />
                  <div>
                    <p className="font-semibold">{errorText[error]}</p>
                    {error === "notFound" && <p className="mt-1 text-xs leading-relaxed text-danger/80">{t.errNotFoundHint}</p>}
                  </div>
                </div>
              )}
            </form>

            {savedCodes.length > 0 && (
              <div className="flex flex-col gap-2.5 border-t border-line/60 pt-4">
                <p className="tracking-overline text-xs font-semibold text-ink-3">{t.savedCodesLabel}</p>
                <ul className="flex flex-wrap gap-2">
                  {savedCodes.slice(-4).reverse().map((saved) => (
                    <li key={saved}>
                      <button
                        type="button"
                        dir="ltr"
                        disabled={loading}
                        onClick={() => {
                          setCode(saved);
                          void lookup(saved);
                        }}
                        className="min-h-9 rounded-lg border border-line bg-surface-2 px-3 font-mono text-xs font-semibold tracking-wider text-ink-2 transition-colors duration-200 hover:border-neon/60 hover:bg-neon/5 hover:text-neon disabled:opacity-50"
                      >
                        {saved}
                      </button>
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/${locale}/my-complaints`}
                  className="link-underline inline-flex items-center gap-1.5 self-start text-sm font-semibold text-neon"
                >
                  {t.myComplaintsLink}
                  <Icon name="arrow-right" size={16} mirror />
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <section className="card-surface p-5 sm:p-6" aria-labelledby="track-know">
          <h2 id="track-know" className="tracking-overline text-xs font-semibold text-ink-3">
            {t.pointsTitle}
          </h2>
          <ul className="mt-4 flex flex-col gap-4">
            {points.map((point) => (
              <li key={point.title} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink" aria-hidden="true">
                  <Icon name={point.icon} size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">{point.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{point.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* ------------------------------------------------------------ Result column */}
      <div ref={resultRef} className="min-w-0 scroll-mt-24" aria-live="polite">
        {loading ? (
          <ResultSkeleton label={t.checking} />
        ) : result && meta ? (
          <Card accent={accent} key={resultCode} className="motion-safe:animate-fade-up">
            <CardContent className="flex flex-col gap-6 p-5 sm:p-6">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                    <CategoryIcon id={result.category} size={24} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold leading-tight text-ink sm:text-2xl">
                      {getCategoryLabel(result.category, locale)}
                    </h2>
                    <p className="mt-1 text-sm text-ink-3">{formatMessage(t.updatedOn, { date: formatDate(result.updatedAt, locale) })}</p>
                  </div>
                </div>
                <Badge variant={meta.variant}>{getStatusLabel(result.status, locale)}</Badge>
              </div>

              {/* Code strip */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-neon/40 bg-neon/5 px-4 py-3">
                <div className="min-w-0">
                  <p className="tracking-overline text-xs font-semibold text-ink-3">{t.codeLabel}</p>
                  <span dir="ltr" className="mt-0.5 block truncate font-mono text-base font-bold tracking-wider text-neon sm:text-lg">
                    {resultCode}
                  </span>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
                  <Icon name={copied ? "check" : "copy"} size={16} />
                  {copied ? m.common.copied : m.common.copy}
                </Button>
              </div>

              {/* Progress */}
              {stages && (
                <div className="rounded-xl border border-line/60 bg-surface-2/40 px-3 py-5 sm:px-6">
                  <StageRail stages={stages} label={t.stageReported} />
                </div>
              )}

              {/* Status notices */}
              {result.status === "pending_review" && <Notice tone="warn" icon="clock">{t.noticePending}</Notice>}
              {result.status === "rejected" && <Notice tone="danger" icon="shield-alert">{t.noticeRejected}</Notice>}
              {result.status === "reopened" && <Notice tone="danger" icon="alert-triangle">{t.noticeReopened}</Notice>}
              {result.status === "citizen_fix_pending_verification" && <Notice tone="neon" icon="users">{t.noticeVerifying}</Notice>}

              {/* Details */}
              <section aria-labelledby="track-details">
                <h3 id="track-details" className="sr-only">
                  {t.detailsTitle}
                </h3>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <DetailItem icon="map-pin" label={t.detailsLocation}>
                    {result.areaName}
                    {result.townName && result.townName !== result.areaName ? `, ${result.townName}` : ""}
                  </DetailItem>
                  <DetailItem icon="building" label={t.detailsAuthority}>
                    {result.authority
                      ? `${isUrdu ? result.authority.name_ur : result.authority.name_en} (${result.authority.short_name})`
                      : t.authorityPending}
                  </DetailItem>
                  <DetailItem icon="clock" label={t.detailsReported}>
                    {formatDate(result.createdAt, locale)}
                  </DetailItem>
                  <DetailItem icon="refresh" label={t.detailsUpdated}>
                    {formatDate(result.updatedAt, locale)}
                  </DetailItem>
                </dl>
              </section>

              {/* Photos */}
              {(result.photoUrl || result.afterPhotoUrl) && (
                <section aria-labelledby="track-photos">
                  <h3 id="track-photos" className="mb-3 text-sm font-semibold text-ink">
                    {t.photoTitle}
                  </h3>
                  <div className={cn("grid gap-3", result.photoUrl && result.afterPhotoUrl && "sm:grid-cols-2")}>
                    {[
                      { src: result.photoUrl, label: m.common.before },
                      { src: result.afterPhotoUrl, label: m.common.after },
                    ].map(
                      (photo) =>
                        photo.src && (
                          <figure key={photo.label} className="relative aspect-video w-full overflow-hidden rounded-xl border border-line/60 bg-surface-2">
                            <Image src={photo.src} alt={t.photoAlt} fill sizes="(max-width: 1024px) 100vw, 400px" className="object-cover" />
                            {result.photoUrl && result.afterPhotoUrl && (
                              <figcaption className="absolute start-2.5 top-2.5 rounded-full border border-line bg-bg-deep/80 px-2.5 py-0.5 text-xs font-medium text-ink">
                                {photo.label}
                              </figcaption>
                            )}
                          </figure>
                        )
                    )}
                  </div>
                </section>
              )}

              {/* Activity log */}
              {activity.length > 0 && (
                <section aria-labelledby="track-activity">
                  <h3 id="track-activity" className="mb-4 text-sm font-semibold text-ink">
                    {t.activityTitle}
                  </h3>
                  <ol className="flex flex-col">
                    {activity.map((entry, index) => {
                      const isLatest = index === 0;
                      const isLast = index === activity.length - 1;
                      return (
                        <li key={`${entry.created_at}-${index}`} className="grid grid-cols-[1.25rem_1fr] gap-x-3">
                          <div className="flex flex-col items-center">
                            <span
                              className={cn(
                                "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                                isLatest ? "bg-neon" : "bg-line"
                              )}
                              aria-hidden="true"
                            />
                            {!isLast && <span className="my-1 w-px flex-1 bg-line/70" aria-hidden="true" />}
                          </div>
                          <div className={cn("min-w-0", !isLast && "pb-5")}>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <p className={cn("text-sm font-semibold", isLatest ? "text-ink" : "text-ink-2")}>
                                {getStatusLabel(entry.status, locale)}
                              </p>
                              {isLatest && (
                                <span className="rounded-full border border-neon/40 bg-neon/10 px-2 py-px text-xs font-semibold text-neon">
                                  {t.activityLatest}
                                </span>
                              )}
                            </div>
                            {entry.note && <p className="mt-1 text-sm leading-relaxed text-ink-2">{entry.note}</p>}
                            <p className="mt-1 text-xs text-ink-3">{formatDate(entry.created_at, locale)}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              )}

              {/* Actions */}
              <div className="flex flex-col gap-3 border-t border-line/60 pt-5 sm:flex-row sm:flex-wrap">
                {isPublic && (
                  <Link
                    href={`/${locale}/complaint/${result.id}`}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-transparent bg-lime px-5 text-[15px] font-semibold text-on-lime transition-[background-color,box-shadow] duration-200 hover:bg-lime-hover"
                  >
                    {t.viewPublic}
                    <Icon name="arrow-right" size={18} mirror />
                  </Link>
                )}
                <Button type="button" variant="outline" onClick={handleSave} disabled={saved}>
                  <Icon name={saved ? "check-circle" : "plus"} size={18} />
                  {saved ? t.saved : t.saveToMine}
                </Button>
                <Button type="button" variant="ghost" onClick={() => void lookup(resultCode)}>
                  <Icon name="refresh" size={18} />
                  {t.refresh}
                </Button>
              </div>
              {saveFailed && (
                <p role="alert" className="-mt-3 text-xs text-danger">
                  {t.saveFailed}
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          <TrackIdlePanel title={t.idleTitle} body={t.idleBody} stageLabels={[t.stageReported, t.stageInProgress, t.stageResolved]} />
        )}
      </div>
    </div>
  );
}
