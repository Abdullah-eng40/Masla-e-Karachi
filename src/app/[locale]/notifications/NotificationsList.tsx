"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CategoryIcon, Icon, Modal, cn, type IconName } from "@/components/ui";
import { CountUp, Reveal, Skeleton } from "@/components/motion";
import { parseSavedCodes, readSavedCodesRaw } from "@/components/report/savedCodes";
import { STATUS_META, getCategoryLabel, getStatusLabel, type ComplaintStatus } from "@/components/complaint/types";
import {
  LAST_CHECK_KEY,
  NOTIFICATIONS_EVENT,
  checkForStatusChanges,
  clearNotifications,
  markAllRead,
  parseNotifications,
  readNotificationsRaw,
  type AppNotification,
} from "@/components/notifications/notifications";
import { getMessages } from "@/messages";
import EmptyState from "../../_components/EmptyState";
import LinkButton from "../../_components/LinkButton";

type CheckTone = "ok" | "warn" | "danger";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(NOTIFICATIONS_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(NOTIFICATIONS_EVENT, onChange);
  };
}

// null on the server (and during hydration) -> the component shows a skeleton.
function getServerSnapshot(): string | null {
  return null;
}

/** "28 Sept, 14:05" in Karachi time with Latin digits, like every other date on the site. */
function formatDateTime(iso: string, locale: "en" | "ur"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat(`${locale === "ur" ? "ur-PK" : "en-GB"}-u-nu-latn`, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(date);
}

/** The time of the last status check (ms since epoch, as text). "" = never checked on this device. */
function readLastCheckRaw(): string {
  try {
    return window.localStorage.getItem(LAST_CHECK_KEY) ?? "";
  } catch {
    return "";
  }
}

/** "14:05" in Karachi time with Latin digits (24 hour clock), or null if there is nothing usable. */
function formatLastCheck(raw: string | null, locale: "en" | "ur"): string | null {
  const ms = Number(raw);
  if (!raw || !Number.isFinite(ms) || ms <= 0) return null;
  return new Intl.DateTimeFormat(`${locale === "ur" ? "ur-PK" : "en-GB"}-u-nu-latn`, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Karachi",
  }).format(new Date(ms));
}

/** One icon per kind of change, so the list can be scanned without reading every line. */
function iconFor(status: string): IconName {
  if (status === "resolved_department" || status === "resolved_community") return "check-circle";
  if (status === "reopened") return "alert-triangle";
  if (status === "rejected") return "shield-alert";
  if (status === "in_progress") return "clock";
  return "bell";
}

function NotificationCard({ n, locale, t }: { n: AppNotification; locale: "en" | "ur"; t: ReturnType<typeof getMessages>["notifications"] }) {
  const meta = STATUS_META[n.toStatus as ComplaintStatus];
  const isPublic = n.toStatus !== "pending_review" && n.toStatus !== "rejected";
  const alert = n.toStatus === "reopened" || n.toStatus === "rejected";

  return (
    <Card className={cn(!n.read && "border-neon/50")} accent={!n.read ? (alert ? "red" : "teal") : "none"}>
      <CardContent className="flex gap-3.5 p-4 sm:gap-4 sm:p-5">
        <span
          className={cn(
            "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
            alert ? "border-danger/40 bg-danger/10 text-danger" : "border-neon/30 bg-surface-3 text-ink"
          )}
          aria-hidden="true"
        >
          <Icon name={iconFor(n.toStatus)} size={22} />
          {!n.read && <span className="absolute -end-1 -top-1 h-3 w-3 rounded-full border-2 border-surface-1 bg-neon motion-safe:animate-pulse-ring" />}
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-base font-semibold text-ink">
                <CategoryIcon id={n.category} size={16} className="text-ink-3" />
                <span className="truncate">{getCategoryLabel(n.category, locale)}</span>
              </p>
              <p dir="ltr" className="mt-0.5 font-mono text-xs tracking-wider text-ink-3 text-start">
                {n.code}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!n.read && <Badge variant="inProgress">{t.newBadge}</Badge>}
              <time dateTime={n.at} className="text-xs text-ink-3">
                {formatDateTime(n.at, locale)}
              </time>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="sr-only">{t.from}: </span>
            <Badge variant="neutral" dot={false}>
              {getStatusLabel(n.fromStatus, locale)}
            </Badge>
            <Icon name="arrow-right" size={16} mirror className="text-ink-3" />
            <span className="sr-only">{t.to}: </span>
            {meta ? <Badge variant={meta.variant}>{getStatusLabel(n.toStatus, locale)}</Badge> : <span className="font-medium text-ink">{getStatusLabel(n.toStatus, locale)}</span>}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/${locale}/track?code=${encodeURIComponent(n.code)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-transparent bg-lime px-3.5 text-sm font-semibold text-on-lime transition-[background-color,box-shadow] duration-200 hover:bg-lime-hover"
            >
              {t.fullStatus}
              <Icon name="arrow-right" size={16} mirror />
            </Link>
            {isPublic && (
              <Link
                href={`/${locale}/complaint/${n.complaintId}`}
                className="inline-flex min-h-9 items-center rounded-xl border border-line px-3.5 text-sm font-medium text-ink transition-colors duration-200 hover:border-neon/60 hover:bg-neon/5 hover:text-neon"
              >
                {t.publicPage}
              </Link>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2.5 text-xs font-semibold text-ink-3 tracking-overline">
        {title}
        <span className="rounded-full border border-line bg-surface-2 px-2 py-px font-mono text-xs text-ink-2 tabular">{count}</span>
        <span className="h-px flex-1 bg-line/60" aria-hidden="true" />
      </h2>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  );
}

/**
 * Page 8 - Notifications: "alerts when status changes". No accounts: this browser remembers the
 * last status of every saved tracking code and lists what changed. Unread items are highlighted
 * and marked read when the person leaves the page.
 */
export default function NotificationsList({ locale }: { locale: "en" | "ur" }) {
  const t = getMessages(locale).notifications;
  const raw = useSyncExternalStore<string | null>(subscribe, readNotificationsRaw, getServerSnapshot);
  const items = useMemo(() => (raw === null ? null : parseNotifications(raw)), [raw]);
  const savedRaw = useSyncExternalStore<string | null>(subscribe, readSavedCodesRaw, getServerSnapshot);
  const savedCount = useMemo(() => (savedRaw === null ? null : parseSavedCodes(savedRaw).length), [savedRaw]);
  const lastCheckRaw = useSyncExternalStore<string | null>(subscribe, readLastCheckRaw, getServerSnapshot);

  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{ tone: CheckTone; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // Which alerts were unread when the page opened. They stay under "New" for the whole visit,
  // even after something marks them read.
  const [newIds, setNewIds] = useState<Set<string> | null>(null);

  if (items !== null && newIds === null) {
    setNewIds(new Set(items.filter((n) => !n.read).map((n) => n.id)));
  }

  // Everything shown here counts as read once the person leaves the page.
  useEffect(() => () => markAllRead(), []);

  async function checkNow() {
    setChecking(true);
    setCheckResult(null);
    const outcome = await checkForStatusChanges(true);
    setChecking(false);
    setCheckResult(
      outcome === "failed"
        ? { tone: "danger", text: t.checkFailed }
        : outcome === "skipped"
          ? { tone: "warn", text: t.checkSkipped }
          : { tone: "ok", text: t.checkDone }
    );
  }

  if (items === null || savedCount === null) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-6">
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="card" className="h-24" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="card" className="h-36" />
          ))}
        </div>
        <span className="sr-only">{getMessages(locale).common.loading}</span>
      </div>
    );
  }

  const unreadNow = items.filter((n) => !n.read).length;
  const fresh = items.filter((n) => (newIds ? newIds.has(n.id) : !n.read));
  const earlier = items.filter((n) => !(newIds ? newIds.has(n.id) : !n.read));

  const lastChecked = formatLastCheck(lastCheckRaw, locale);
  const isUrdu = locale === "ur";

  const stats = [
    { icon: "bell" as const, label: t.statTotal, value: items.length },
    { icon: "alert-triangle" as const, label: t.statUnread, value: unreadNow },
    { icon: "eye" as const, label: t.statSaved, value: savedCount },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="card-surface flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
              <Icon name={stat.icon} size={20} />
            </span>
            <div className="min-w-0">
              <dd className="font-mono text-2xl font-bold leading-none text-ink tabular sm:text-3xl">
                <CountUp value={stat.value} locale={locale} />
              </dd>
              <dt className="mt-1.5 text-xs leading-snug text-ink-3 sm:text-sm">{stat.label}</dt>
            </div>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" onClick={() => void checkNow()} loading={checking} disabled={savedCount === 0}>
          <Icon name="refresh" size={16} />
          {t.checkNow}
        </Button>
        {unreadNow > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <Icon name="check" size={16} />
            {t.markAllRead}
          </Button>
        )}
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} className="hover:text-danger">
            <Icon name="trash" size={16} />
            {t.clearList}
          </Button>
        )}
        <div aria-live="polite" className="w-full sm:w-auto">
          {checkResult && (
            <span
              role="status"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium motion-safe:animate-fade-in",
                checkResult.tone === "ok" && "border-neon/40 bg-surface-3 text-ink",
                checkResult.tone === "warn" && "border-warn/40 bg-warn/10 text-warn",
                checkResult.tone === "danger" && "border-danger/40 bg-danger/10 text-danger"
              )}
            >
              <Icon name={checkResult.tone === "ok" ? "check-circle" : "alert-triangle"} size={14} />
              {checkResult.text}
            </span>
          )}
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-relaxed text-ink-3">
        {lastChecked && (
          <span>
            {isUrdu ? "آخری جانچ" : "Last checked"} <span className="font-mono tabular">{lastChecked}</span>
          </span>
        )}
        <span>
          {isUrdu
            ? "جب تک یہ ویب سائٹ کھلی ہے، اطلاعات ہر چند منٹ بعد چیک ہوتی ہیں۔"
            : "Alerts are checked every few minutes while this site is open."}
        </span>
      </p>

      {items.length === 0 ? (
        <EmptyState icon={<Icon name="bell" size={28} />} title={t.emptyTitle} message={savedCount === 0 ? t.emptyNoCodes : t.emptyWithCodes}>
          <div className="mt-2">
            <LinkButton href={`/${locale}/${savedCount === 0 ? "track" : "my-complaints"}`}>
              <Icon name={savedCount === 0 ? "search" : "list"} size={18} />
              {savedCount === 0 ? t.goTrack : t.seeMyComplaints}
            </LinkButton>
          </div>
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-8">
          {fresh.length > 0 && (
            <Group title={t.groupNew} count={fresh.length}>
              {fresh.map((n, i) => (
                <li key={n.id}>
                  <Reveal delay={Math.min(i, 4) * 60}>
                    <NotificationCard n={n} locale={locale} t={t} />
                  </Reveal>
                </li>
              ))}
            </Group>
          )}
          {earlier.length > 0 && (
            <Group title={t.groupEarlier} count={earlier.length}>
              {earlier.map((n, i) => (
                <li key={n.id}>
                  <Reveal delay={Math.min(i, 4) * 60}>
                    <NotificationCard n={n} locale={locale} t={t} />
                  </Reveal>
                </li>
              ))}
            </Group>
          )}
        </div>
      )}

      <p className="flex items-start gap-2.5 rounded-xl border border-line/60 bg-surface-1/60 p-4 text-sm leading-relaxed text-ink-2">
        <Icon name="lock" size={18} className="mt-0.5 text-neon" />
        <span>{t.localOnly}</span>
      </p>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        size="sm"
        title={t.clearTitle}
        description={t.clearBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              {getMessages(locale).common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                clearNotifications();
                setConfirmClear(false);
              }}
            >
              <Icon name="trash" size={16} />
              {t.clearConfirm}
            </Button>
          </>
        }
      />
    </div>
  );
}
