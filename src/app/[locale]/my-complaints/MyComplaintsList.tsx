"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CategoryIcon, Icon, Modal, cn } from "@/components/ui";
import { CountUp, Skeleton } from "@/components/motion";
import { SAVED_CODES_EVENT, SAVED_CODES_KEY } from "@/components/report/savedCodes";
import { STATUS_META, getCategoryLabel, getStatusLabel, type ComplaintStatus } from "@/components/complaint/types";
import { formatMessage, getMessages } from "@/messages";
import { formatDate, type AppLocale } from "../../_lib/format";
import EmptyState from "../../_components/EmptyState";
import LinkButton from "../../_components/LinkButton";

interface TrackedComplaint {
  id: string;
  category: string;
  status: string;
  areaName: string;
  authority: { name_en: string; name_ur: string; short_name: string } | null;
  createdAt: string;
  updatedAt: string;
}

type Entry =
  | { kind: "ok"; data: TrackedComplaint }
  | { kind: "notfound" }
  | { kind: "limited" }
  | { kind: "error" };

// /api/track allows 20 lookups per hour per connection. So: check at most 8 codes
// automatically, remember answers for 2 minutes, and let the visitor check the rest by hand.
const MAX_AUTO_CHECKS = 8;
const CACHE_MS = 2 * 60 * 1000;
const cache = new Map<string, { at: number; entry: Entry }>();

type Filter = "all" | "open" | "resolved";

const isResolved = (status: string) => status === "resolved_department" || status === "resolved_community";
const isOpen = (status: string) => !isResolved(status) && status !== "rejected";

/** How many of the three bar segments are filled for a status. */
function progressFor(status: string): number {
  if (status === "in_progress" || status === "citizen_fix_pending_verification") return 2;
  if (isResolved(status)) return 3;
  if (status === "rejected") return 0;
  return 1;
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SAVED_CODES_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SAVED_CODES_EVENT, onChange);
  };
}

function getSnapshot(): string {
  try {
    return window.localStorage.getItem(SAVED_CODES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

// null on the server (and during hydration) -> the component shows "Loading...".
function getServerSnapshot(): string | null {
  return null;
}

function parseCodes(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

async function fetchStatus(code: string): Promise<Entry> {
  try {
    const res = await fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; code?: string; complaint?: TrackedComplaint } | null;
    if (res.status === 404 || body?.code === "NOT_FOUND") return { kind: "notfound" };
    if (res.status === 429 || body?.code === "RATE_LIMITED") return { kind: "limited" };
    if (!res.ok || body?.ok === false || !body?.complaint) return { kind: "error" };
    return { kind: "ok", data: body.complaint };
  } catch {
    return { kind: "error" };
  }
}

/** Looks one code up (or reuses a fresh answer) and remembers it. */
async function loadEntry(code: string, force: boolean): Promise<Entry> {
  const hit = cache.get(code);
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit.entry;
  const entry = await fetchStatus(code);
  if (entry.kind === "ok" || entry.kind === "notfound") cache.set(code, { at: Date.now(), entry });
  return entry;
}

/**
 * Anonymous "my complaints": there are no accounts, so the tracking codes a
 * person chose to save live only in THIS browser's localStorage. Each code
 * is looked up through /api/track and shown with its current status.
 */
export default function MyComplaintsList({ locale }: { locale: AppLocale }) {
  const isUrdu = locale === "ur";
  const messages = getMessages(locale);
  const m = messages.myComplaints;
  const raw = useSyncExternalStore<string | null>(subscribe, getSnapshot, getServerSnapshot);
  const codes = useMemo(() => parseCodes(raw), [raw]);

  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [round, setRound] = useState(0); // bumped by "Refresh all"
  const [autoDone, setAutoDone] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [toRemove, setToRemove] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Automatic first check, one code at a time (kind to the rate limit).
  useEffect(() => {
    if (!codes || codes.length === 0) return;
    let cancelled = false;
    void (async () => {
      const force = round > 0;
      for (const code of codes.slice(0, MAX_AUTO_CHECKS)) {
        const entry = await loadEntry(code, force);
        if (cancelled) return;
        setEntries((prev) => ({ ...prev, [code]: entry }));
        if (entry.kind === "limited") break;
      }
      if (!cancelled) setAutoDone(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [codes, round]);

  const checkOne = useCallback(async (code: string) => {
    setBusy((prev) => ({ ...prev, [code]: true }));
    const entry = await loadEntry(code, true);
    setEntries((prev) => ({ ...prev, [code]: entry }));
    setBusy((prev) => ({ ...prev, [code]: false }));
  }, []);

  function refreshAll() {
    cache.clear();
    setEntries({});
    setAutoDone(false);
    setRound((r) => r + 1);
  }

  function remove(code: string) {
    const next = (parseCodes(getSnapshot()) ?? []).filter((c) => c !== code);
    try {
      window.localStorage.setItem(SAVED_CODES_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota / private-mode errors */
    }
    cache.delete(code);
    window.dispatchEvent(new Event(SAVED_CODES_EVENT));
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode((current) => (current === code ? null : current)), 2000);
    } catch {
      setCopiedCode(null);
    }
  }

  // Loading the saved list from this browser.
  if (codes === null) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-6">
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="card" className="h-24" />
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} variant="card" className="h-52" />
          ))}
        </div>
        <span className="sr-only">{messages.common.loading}</span>
      </div>
    );
  }

  if (codes.length === 0) {
    return (
      <EmptyState icon={<Icon name="inbox" size={28} />} title={m.emptyTitle} message={m.empty}>
        <div className="mt-2 flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
          <LinkButton href={`/${locale}/track`} variant="outline" className="w-full sm:w-auto">
            <Icon name="search" size={18} />
            {m.goTrack}
          </LinkButton>
          <LinkButton href={`/${locale}/report`} className="w-full sm:w-auto">
            <Icon name="plus" size={18} />
            {m.reportCta}
          </LinkButton>
        </div>
      </EmptyState>
    );
  }

  const loaded = codes.map((code) => (entries[code]?.kind === "ok" ? (entries[code] as { kind: "ok"; data: TrackedComplaint }).data : null));
  const openCount = loaded.filter((d) => d && isOpen(d.status)).length;
  const resolvedCount = loaded.filter((d) => d && isResolved(d.status)).length;

  const visible = codes.filter((code) => {
    if (filter === "all") return true;
    const entry = entries[code];
    if (entry?.kind !== "ok") return false;
    return filter === "open" ? isOpen(entry.data.status) : isResolved(entry.data.status);
  });

  const stats = [
    { icon: "list" as const, label: m.statTotal, value: codes.length },
    { icon: "clock" as const, label: m.statOpen, value: openCount },
    { icon: "check-circle" as const, label: m.statResolved, value: resolvedCount },
  ];
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: m.filterAll },
    { id: "open", label: m.filterOpen },
    { id: "resolved", label: m.filterResolved },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Summary */}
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

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label={m.filterLabel} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-200",
                filter === f.id
                  ? "border-ink bg-ink text-bg"
                  : "border-line bg-surface-2 text-ink-2 hover:border-neon/60 hover:text-neon"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={refreshAll} disabled={!autoDone && Object.keys(entries).length === 0} className="self-start sm:self-auto">
          <Icon name="refresh" size={16} />
          {m.refresh}
        </Button>
      </div>

      {/* Cards */}
      {visible.length === 0 ? (
        <EmptyState icon={<Icon name="filter" size={28} />} message={m.filterEmpty}>
          <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
            {m.filterAll}
          </Button>
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {visible.map((code) => {
            const index = codes.indexOf(code);
            const entry = entries[code];
            const waiting = !entry && !autoDone && index < MAX_AUTO_CHECKS;
            const data = entry?.kind === "ok" ? entry.data : null;
            const meta = data ? STATUS_META[data.status as ComplaintStatus] : null;
            const isPublic = data ? data.status !== "pending_review" && data.status !== "rejected" : false;
            const filled = data ? progressFor(data.status) : 0;
            const alert = data?.status === "reopened";
            const needsCheck = (!entry || entry.kind === "limited" || entry.kind === "error") && !waiting;

            return (
              <li key={code} className="min-w-0">
                <Card accent={data ? (alert || data.status === "rejected" ? "red" : "teal") : "none"} interactive={Boolean(data)} className="h-full">
                  <CardContent className="flex h-full flex-col gap-4 p-5">
                    {/* Top: category + status */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                          {data ? <CategoryIcon id={data.category} size={20} /> : <Icon name="file-text" size={20} />}
                        </span>
                        <div className="min-w-0">
                          {data ? (
                            <p className="truncate text-base font-semibold text-ink">
                              {getCategoryLabel(data.category, locale)}
                            </p>
                          ) : waiting ? (
                            <Skeleton className="h-4 w-28" />
                          ) : (
                            <p className="text-sm text-ink-3">{entry?.kind === "notfound" ? m.notFound : m.notChecked}</p>
                          )}
                        </div>
                      </div>
                      {data && meta && <Badge variant={meta.variant}>{getStatusLabel(data.status, locale)}</Badge>}
                    </div>

                    {/* Code */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-neon/30 bg-neon/5 py-2 ps-3.5 pe-2">
                      <span dir="ltr" className="truncate font-mono text-sm font-bold tracking-wider text-neon sm:text-base">
                        {code}
                      </span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void copyCode(code)} aria-label={messages.common.copy}>
                        <Icon name={copiedCode === code ? "check" : "copy"} size={16} />
                        {copiedCode === code ? messages.common.copied : messages.common.copy}
                      </Button>
                    </div>

                    {/* Body */}
                    {data && (
                      <>
                        <div className="flex gap-1.5" aria-hidden="true">
                          {[1, 2, 3].map((n) => (
                            <span
                              key={n}
                              className={cn(
                                "h-1.5 flex-1 rounded-full transition-colors duration-500",
                                n <= filled ? (alert ? "bg-danger" : "bg-neon") : "bg-line/70"
                              )}
                            />
                          ))}
                        </div>
                        <ul className="flex flex-col gap-2 text-sm text-ink-2">
                          <li className="flex items-center gap-2">
                            <Icon name="map-pin" size={16} className="text-ink-3" />
                            <span className="truncate">{data.areaName}</span>
                          </li>
                          {data.authority && (
                            <li className="flex items-center gap-2">
                              <Icon name="building" size={16} className="text-ink-3" />
                              <span className="truncate">
                                {isUrdu ? data.authority.name_ur : data.authority.name_en} ({data.authority.short_name})
                              </span>
                            </li>
                          )}
                          <li className="flex items-center gap-2 text-xs text-ink-3">
                            <Icon name="clock" size={16} />
                            <span>
                              {formatDate(data.createdAt, locale)} · {formatMessage(m.updatedOn, { date: formatDate(data.updatedAt, locale) })}
                            </span>
                          </li>
                        </ul>
                      </>
                    )}

                    {waiting && (
                      <p className="flex items-center gap-2 text-sm text-ink-3" role="status">
                        <span className="h-1.5 w-1.5 rounded-full bg-neon motion-safe:animate-pulse" aria-hidden="true" />
                        {m.checking}
                      </p>
                    )}
                    {entry?.kind === "limited" && (
                      <p role="alert" className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
                        <Icon name="clock" size={16} className="mt-0.5" />
                        {m.rateLimited}
                      </p>
                    )}
                    {entry?.kind === "error" && (
                      <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                        <Icon name="alert-triangle" size={16} className="mt-0.5" />
                        {m.checkFailed}
                      </p>
                    )}
                    {entry?.kind === "notfound" && (
                      <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                        <Icon name="alert-triangle" size={16} className="mt-0.5" />
                        {m.notFound}
                      </p>
                    )}

                    {/* Actions */}
                    <div className="mt-auto flex flex-wrap gap-2 border-t border-line/60 pt-4">
                      {needsCheck && (
                        <Button size="sm" loading={busy[code] === true} onClick={() => void checkOne(code)}>
                          <Icon name="refresh" size={16} />
                          {m.checkNow}
                        </Button>
                      )}
                      {data && (
                        <Link
                          href={`/${locale}/track?code=${encodeURIComponent(code)}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-transparent bg-lime px-3.5 text-sm font-semibold text-on-lime transition-[background-color,box-shadow] duration-200 hover:bg-lime-hover"
                        >
                          {m.viewDetails}
                          <Icon name="arrow-right" size={16} mirror />
                        </Link>
                      )}
                      {data && isPublic && (
                        <Link
                          href={`/${locale}/complaint/${data.id}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line px-3.5 text-sm font-medium text-ink transition-colors duration-200 hover:border-neon/60 hover:bg-neon/5 hover:text-neon"
                        >
                          {m.viewPublic}
                        </Link>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setToRemove(code)} className="ms-auto hover:text-danger">
                        <Icon name="trash" size={16} />
                        {messages.common.remove}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <p className="flex items-start gap-2.5 rounded-xl border border-line/60 bg-surface-1/60 p-4 text-sm leading-relaxed text-ink-2">
        <Icon name="lock" size={18} className="mt-0.5 text-neon" />
        <span>{m.localOnly}</span>
      </p>

      <Modal
        open={toRemove !== null}
        onClose={() => setToRemove(null)}
        size="sm"
        title={m.removeTitle}
        description={m.removeBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setToRemove(null)}>
              {messages.common.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (toRemove) remove(toRemove);
                setToRemove(null);
              }}
            >
              <Icon name="trash" size={16} />
              {m.removeConfirm}
            </Button>
          </>
        }
      >
        {toRemove && (
          <p dir="ltr" className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-center font-mono text-sm font-bold tracking-wider text-neon">
            {toRemove}
          </p>
        )}
      </Modal>
    </div>
  );
}
