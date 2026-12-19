"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CategoryIcon,
  Icon,
  Input,
  Modal,
  cn,
  type BadgeVariant,
  type IconName,
} from "@/components/ui";
import {
  Bone,
  ErrorPanel,
  FilterPill,
  OfflineBanner,
  Pager,
  SecretInput,
  SecureCard,
  StatCard,
  StatCardSkeleton,
  Tabs,
  ToastViewport,
  tabId,
  tabPanelId,
  useToasts,
  type ToastTone,
} from "@/components/dashboard";
import { CATEGORIES } from "@/components/report/CategoryStep";
import { STATUS_META, type ComplaintStatus } from "@/components/complaint/types";
import { formatMessage, getMessages, type Messages } from "@/messages";
import EmptyState from "../../_components/EmptyState";

type Text = Messages["admin"];
type Tab = "queue" | "messages" | "audit";
type MessageStatus = "new" | "in_review" | "closed";
type Notify = (tone: ToastTone, message: string) => void;

const TABS_ID = "admin";
const AUDIT_PAGE_SIZE = 15;

interface AdminInfo {
  email: string;
  role: string;
}
interface QueueComplaint {
  id: string;
  category: string;
  description: string;
  areaName: string;
  townName: string;
  latitude: number;
  longitude: number;
  status: string;
  isSensitive: boolean;
  createdAt: string;
  hasPhoto: boolean;
  hasVideo: boolean;
  photoUrl: string | null;
  videoUrl: string | null;
  /** Hints about the photo. Only hints: the moderator decides. gpsMatch: true near the pin, false far, null unknown. */
  photoCheck?: { reused: boolean; gpsMatch: boolean | null; aiFlag: boolean };
  authority: { shortName: string; nameEn: string; nameUr: string } | null;
}
interface AdminMessage {
  id: string;
  kind: string;
  message: string;
  complaintRef: string | null;
  complaintId: string | null;
  replyContact: string | null;
  status: string;
  createdAt: string;
}
interface AuditEntry {
  id: string;
  adminEmail: string;
  action: string;
  complaintId: string | null;
  messageId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

type ApiResult<T> = { ok: true; data: T } | { ok: false; code: string; status: number };

async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; code?: string };
    if (!res.ok || data.ok === false) return { ok: false, code: data.code ?? "SERVER_ERROR", status: res.status };
    return { ok: true, data };
  } catch {
    return { ok: false, code: "NETWORK", status: 0 };
  }
}

function errorText(text: Text, code: string): string {
  const errors = text.errors as Record<string, string>;
  return errors[code] ?? text.errors.SERVER_ERROR;
}

export default function AdminPanel({
  locale,
  text,
  statusText,
}: {
  locale: "en" | "ur";
  text: Text;
  statusText: Record<string, string>;
}) {
  const loc = locale;
  const [admin, setAdmin] = useState<AdminInfo | null | undefined>(undefined); // undefined = checking, null = signed out
  const [tab, setTab] = useState<Tab>("queue");
  const toasts = useToasts();

  useEffect(() => {
    let cancelled = false;
    api<{ admin: AdminInfo }>("/api/admin/session").then((r) => {
      if (!cancelled) setAdmin(r.ok ? r.data.admin : null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignedOut = useCallback(() => setAdmin(null), []);

  async function signOut() {
    await api("/api/admin/logout", { method: "POST", body: {} });
    setAdmin(null);
  }

  if (admin === undefined) {
    return (
      <div className="mx-auto w-full max-w-md" aria-busy="true">
        <div className="card-surface flex flex-col items-center gap-5 p-8">
          <Bone className="h-16 w-16 rounded-full" />
          <Bone className="h-6 w-44 rounded-md" />
          <Bone className="h-12 w-full rounded-xl" />
          <Bone className="h-12 w-full rounded-xl" />
          <Bone className="h-12 w-full rounded-xl" />
          <span className="sr-only">{text.checkingSession}</span>
        </div>
      </div>
    );
  }
  if (admin === null) return <LoginForm text={text} onSignedIn={setAdmin} />;

  // The audit log is for the 'admin' role only. A moderator never sees the tab and the endpoint is never called.
  const canSeeAudit = admin.role === "admin";
  const tabItems: { id: Tab; label: string; icon: "inbox" | "mail" | "list" }[] = [
    { id: "queue", label: text.tabQueue, icon: "inbox" },
    { id: "messages", label: text.tabMessages, icon: "mail" },
    ...(canSeeAudit ? [{ id: "audit" as const, label: text.tabAudit, icon: "list" as const }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <OfflineBanner message={text.offline} />

      {/* Account row */}
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
            <Icon name="shield-check" size={22} />
          </span>
          <p className="min-w-0 truncate text-sm text-ink-2" dir="ltr">
            {formatMessage(text.signedInAs, { email: admin.email })}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={signOut}>
          <Icon name="lock" size={16} />
          {text.signOut}
        </Button>
      </div>

      {/* Sticky tab bar, sits just under the site navbar */}
      <div className="sticky top-16 z-30 -mx-4 bg-bg/90 px-4 py-2 sm:mx-0 sm:px-0">
        <Tabs<Tab>
          idBase={TABS_ID}
          label={text.tabsLabel}
          value={tab}
          onChange={setTab}
          items={tabItems}
        />
      </div>

      <div role="tabpanel" id={tabPanelId(TABS_ID)} aria-labelledby={tabId(TABS_ID, tab)} tabIndex={0} className="focus-visible:outline-offset-4">
        {tab === "queue" && <QueueTab locale={loc} text={text} statusText={statusText} onSignedOut={handleSignedOut} notify={toasts.push} />}
        {tab === "messages" && <MessagesTab locale={loc} text={text} onSignedOut={handleSignedOut} notify={toasts.push} />}
        {tab === "audit" && canSeeAudit && <AuditTab locale={loc} text={text} onSignedOut={handleSignedOut} />}
      </div>

      <ToastViewport items={toasts.items} onDismiss={toasts.dismiss} dismissLabel={text.dismiss} />
    </div>
  );
}

// ----------------------------------------------------------------------------- login

function LoginForm({ text, onSignedIn }: { text: Text; onSignedIn: (admin: AdminInfo) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy || !email || !password) return;
    setBusy(true);
    setError(null);
    const r = await api<{ admin: AdminInfo }>("/api/admin/login", { method: "POST", body: { email, password } });
    setBusy(false);
    if (!r.ok) {
      setError(errorText(text, r.code));
      return;
    }
    setPassword("");
    onSignedIn(r.data.admin);
  }

  return (
    <SecureCard title={text.loginTitle} description={text.loginHint} footnote={text.loginFootnote}>
      <div className="flex flex-col gap-4">
        <Input
          label={text.email}
          type="email"
          dir="ltr"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <SecretInput
          label={text.password}
          autoComplete="current-password"
          value={password}
          error={error ?? undefined}
          onChange={setPassword}
          onEnter={() => void submit()}
          showLabel={text.showPassword}
          hideLabel={text.hidePassword}
        />
        <Button onClick={() => void submit()} loading={busy} disabled={!email || !password} fullWidth size="lg">
          {busy ? text.signingIn : text.signIn}
        </Button>
      </div>
    </SecureCard>
  );
}

// ----------------------------------------------------------------------------- shared bits

function useLoader<T>(load: () => Promise<ApiResult<T>>, onSignedOut: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const signedOutRef = useRef(onSignedOut);

  useEffect(() => {
    signedOutRef.current = onSignedOut;
  }, [onSignedOut]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const r = await load();
      if (cancelled) return;
      setLoading(false);
      if (r.ok) {
        setData(r.data);
        setError(null);
        return;
      }
      if (r.status === 401) signedOutRef.current();
      setError(r.code);
    })();
    return () => {
      cancelled = true;
    };
  }, [load, reloadKey]);

  return { data, error, loading, reload: () => setReloadKey((k) => k + 1) };
}

function formatWhen(iso: string, locale: "en" | "ur"): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(locale === "ur" ? "ur-PK" : "en-GB");
}

function ErrorLine({ text, code }: { text: Text; code: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
      <Icon name="alert-triangle" size={16} className="mt-1" />
      <span>{errorText(text, code)}</span>
    </p>
  );
}

/** Copies a value to the clipboard and shows "Copied" for a moment. */
function CopyButton({ value, text }: { value: string; text: Text }) {
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(false), 1800);
    return () => window.clearTimeout(timer);
  }, [done]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
    } catch {
      /* clipboard not available: nothing to do */
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors",
        done ? "border-neon/50 bg-surface-3 text-ink" : "border-line text-ink-2 hover:border-neon/60 hover:text-neon"
      )}
    >
      <Icon name={done ? "check" : "copy"} size={14} />
      <span aria-live="polite">{done ? text.copied : text.copy}</span>
    </button>
  );
}

function Toolbar({ text, onReload, loading, children }: { text: Text; onReload: () => void; loading: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <span className="flex-1" />
      <Button variant="outline" size="sm" onClick={onReload} loading={loading}>
        {!loading && <Icon name="refresh" size={16} />}
        {text.reload}
      </Button>
    </div>
  );
}

function CardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
      {Array.from({ length: count }, (_, n) => (
        <div key={n} className="card-surface flex flex-col gap-3 p-5">
          <Bone className="h-6 w-2/5 rounded-md" />
          <Bone className="h-4 w-full rounded-md" />
          <Bone className="h-4 w-4/5 rounded-md" />
          <Bone className="h-10 w-48 rounded-xl" />
        </div>
      ))}
    </div>
  );
}

function DetailRow({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} size={16} className="mt-1 text-ink-3" />
      <div className="min-w-0">
        <dt className="text-xs text-ink-3">{label}</dt>
        <dd className="text-sm text-ink">{children}</dd>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------- moderation queue

function QueueTab({
  locale,
  text,
  statusText,
  onSignedOut,
  notify,
}: {
  locale: "en" | "ur";
  text: Text;
  statusText: Record<string, string>;
  onSignedOut: () => void;
  notify: Notify;
}) {
  const load = useCallback(() => api<{ complaints: QueueComplaint[] }>("/api/admin/complaints?status=pending_review"), []);
  const { data, error, loading, reload } = useLoader(load, onSignedOut);

  function afterDecision(message: string, auditLogged: boolean) {
    if (auditLogged) notify("success", message);
    else notify("warning", `${message} ${text.auditWarning}`);
    reload();
  }

  const stats = useMemo(() => {
    const list = data?.complaints ?? [];
    return {
      waiting: list.length,
      sensitive: list.filter((c) => c.isSensitive).length,
      media: list.filter((c) => c.hasPhoto || c.hasVideo).length,
    };
  }, [data]);

  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {data ? (
          <>
            <StatCard label={text.statWaiting} value={stats.waiting} locale={locale} icon="inbox" tone="neon" />
            <StatCard label={text.statSensitive} value={stats.sensitive} locale={locale} icon="shield-alert" tone="warn" />
            <StatCard label={text.statMedia} value={stats.media} locale={locale} icon="image" />
          </>
        ) : (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        )}
      </section>

      <Toolbar text={text} onReload={reload} loading={loading && !!data} />

      {error && <ErrorPanel message={errorText(text, error)} retryLabel={text.retry} onRetry={reload} />}
      {loading && !data && !error && <CardSkeletons />}
      {data && data.complaints.length === 0 && (
        <EmptyState icon={<Icon name="check-circle" size={28} />} title={text.queueEmptyTitle} message={text.queueEmpty} />
      )}
      {data && data.complaints.length > 0 && (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {data.complaints.map((c) => (
            <li key={c.id}>
              <QueueCard
                complaint={c}
                locale={locale}
                text={text}
                statusText={statusText}
                onDone={afterDecision}
                onStale={reload}
                onSignedOut={onSignedOut}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Decision = "approve" | "reject" | "duplicate";

function QueueCard({
  complaint: c,
  locale,
  text,
  statusText,
  onDone,
  onStale,
  onSignedOut,
}: {
  complaint: QueueComplaint;
  locale: "en" | "ur";
  text: Text;
  statusText: Record<string, string>;
  onDone: (message: string, auditLogged: boolean) => void;
  onStale: () => void;
  onSignedOut: () => void;
}) {
  const isUrdu = locale === "ur";
  const [mode, setMode] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [duplicateOf, setDuplicateOf] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const category = CATEGORIES.find((x) => x.id === c.category);
  const meta = STATUS_META[c.status as ComplaintStatus];
  const photoText = getMessages(locale).photoCheck;
  const photoHints = [
    c.photoCheck?.reused ? photoText.reused : null,
    c.photoCheck?.gpsMatch === false ? photoText.gpsFar : null,
    c.photoCheck?.aiFlag ? photoText.aiFlag : null,
  ].filter((hint): hint is string => hint !== null);

  function open(next: Decision) {
    setError(null);
    setMode(next);
  }
  function close() {
    if (!busy) setMode(null);
  }

  async function decide(action: Decision) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const body = action === "approve" ? { action } : action === "reject" ? { action, note } : { action, duplicateOf: duplicateOf.trim() };
    const r = await api<{ auditLogged: boolean }>(`/api/admin/complaints/${c.id}/moderate`, { method: "POST", body });
    setBusy(false);
    if (r.ok) {
      setMode(null);
      onDone(action === "approve" ? text.doneApproved : action === "reject" ? text.doneRejected : text.doneDuplicate, r.data.auditLogged);
      return;
    }
    if (r.status === 401) onSignedOut();
    setError(r.code);
    if (r.code === "NOT_PENDING" || r.code === "NOT_FOUND") {
      setMode(null);
      onStale();
    }
  }

  const categoryLabel = category ? (isUrdu ? category.labelUr : category.labelEn) : c.category;

  return (
    <Card accent={c.isSensitive ? "amber" : "none"}>
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-3 text-neon" aria-hidden="true">
            <CategoryIcon id={c.category} size={18} />
          </span>
          <span className="text-base font-semibold text-ink">{categoryLabel}</span>
          {meta && <Badge variant={meta.variant}>{statusText[c.status] ?? c.status}</Badge>}
          {c.isSensitive && (
            <Badge variant="verified">
              <Icon name="shield-alert" size={12} />
              {text.sensitiveBadge}
            </Badge>
          )}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-ink-3">
          <Icon name="clock" size={14} />
          {formatMessage(text.submitted, { when: formatWhen(c.createdAt, locale) })}
        </p>

        {c.isSensitive && (
          <p className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-ink">
            <Icon name="shield-alert" size={16} className="mt-1 text-warn" />
            <span>{text.sensitiveWarning}</span>
          </p>
        )}

        <p className="whitespace-pre-wrap rounded-xl bg-surface-2/70 p-3 text-sm leading-relaxed text-ink">{c.description}</p>

        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailRow icon="map-pin" label={text.location}>
            {c.areaName}, {c.townName}
            <span dir="ltr" className="mt-0.5 block font-mono text-xs text-ink-3">
              {c.latitude.toFixed(5)}, {c.longitude.toFixed(5)}
            </span>
          </DetailRow>
          <DetailRow icon="building" label={text.authority}>
            {c.authority ? (isUrdu ? c.authority.nameUr : c.authority.nameEn) : text.noAuthority}
          </DetailRow>
          <div className="sm:col-span-2">
            <DetailRow icon="file-text" label={text.idLabel}>
              <span className="flex flex-wrap items-center gap-2">
                <span className="select-all break-all font-mono text-xs" dir="ltr">
                  {c.id}
                </span>
                <CopyButton value={c.id} text={text} />
              </span>
            </DetailRow>
          </div>
        </dl>

        {photoHints.length > 0 && (
          <div role="note" className="flex flex-col gap-1.5 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-ink">
            <p className="flex items-center gap-2 font-semibold">
              <Icon name="alert-triangle" size={16} className="text-warn" />
              {photoText.doubtfulTitle}
            </p>
            <ul className="list-disc ps-6 leading-relaxed">
              {photoHints.map((hint) => (
                <li key={hint}>{hint}</li>
              ))}
            </ul>
            <p className="text-xs text-ink-3">{photoText.hint}</p>
          </div>
        )}

        {(c.hasPhoto || c.hasVideo) && <MediaButtons complaint={c} text={text} onSignedOut={onSignedOut} />}

        <div className="flex flex-wrap gap-2 border-t border-line/60 pt-4">
          <Button size="sm" onClick={() => open("approve")}>
            <Icon name="check" size={16} />
            {text.approve}
          </Button>
          <Button size="sm" variant="danger" onClick={() => open("reject")}>
            {text.reject}
          </Button>
          <Button size="sm" variant="outline" onClick={() => open("duplicate")}>
            <Icon name="copy" size={16} />
            {text.duplicate}
          </Button>
        </div>
      </CardContent>

      <Modal
        open={mode === "approve"}
        onClose={close}
        size="sm"
        title={text.approveTitle}
        description={text.approveBody}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
              {text.cancel}
            </Button>
            <Button size="sm" onClick={() => void decide("approve")} loading={busy}>
              {busy ? text.saving : text.approve}
            </Button>
          </>
        }
      >
        {error && <ErrorLine text={text} code={error} />}
      </Modal>

      <Modal
        open={mode === "reject"}
        onClose={close}
        title={text.rejectTitle}
        description={text.rejectBody}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
              {text.cancel}
            </Button>
            <Button size="sm" variant="danger" onClick={() => void decide("reject")} loading={busy} disabled={!note.trim()}>
              {busy ? text.saving : text.confirm}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input label={text.reasonLabel} hint={text.reasonHint} multiline rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          {error && <ErrorLine text={text} code={error} />}
        </div>
      </Modal>

      <Modal
        open={mode === "duplicate"}
        onClose={close}
        title={text.duplicateTitle}
        description={text.duplicateBody}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
              {text.cancel}
            </Button>
            <Button size="sm" onClick={() => void decide("duplicate")} loading={busy} disabled={!duplicateOf.trim()}>
              {busy ? text.saving : text.confirm}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input label={text.duplicateOfLabel} hint={text.duplicateOfHint} dir="ltr" value={duplicateOf} onChange={(e) => setDuplicateOf(e.target.value)} />
          {error && <ErrorLine text={text} code={error} />}
        </div>
      </Modal>
    </Card>
  );
}

/** Opens photo / video in a new tab. Sensitive files get a fresh 60-second signed link (and an audit row) per click. */
function MediaButtons({ complaint: c, text, onSignedOut }: { complaint: QueueComplaint; text: Text; onSignedOut: () => void }) {
  const [busy, setBusy] = useState<"photo" | "video" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(kind: "photo" | "video") {
    setBusy(kind);
    setError(null);
    const direct = kind === "photo" ? c.photoUrl : c.videoUrl;
    if (!c.isSensitive && direct) {
      setBusy(null);
      window.open(direct, "_blank", "noopener,noreferrer");
      return;
    }
    const r = await api<{ url: string }>(`/api/admin/complaints/${c.id}/media?kind=${kind}`);
    setBusy(null);
    if (!r.ok) {
      if (r.status === 401) onSignedOut();
      setError(r.code);
      return;
    }
    window.open(r.data.url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {c.hasPhoto && (
          <Button size="sm" variant="outline" onClick={() => void open("photo")} loading={busy === "photo"} disabled={busy !== null}>
            {busy !== "photo" && <Icon name="image" size={16} />}
            {text.viewPhoto}
          </Button>
        )}
        {c.hasVideo && (
          <Button size="sm" variant="outline" onClick={() => void open("video")} loading={busy === "video"} disabled={busy !== null}>
            {busy !== "video" && <Icon name="eye" size={16} />}
            {text.viewVideo}
          </Button>
        )}
      </div>
      {c.isSensitive && (
        <p className="flex items-start gap-1.5 text-xs text-ink-3">
          <Icon name="info" size={14} className="mt-1" />
          <span>{text.mediaNote}</span>
        </p>
      )}
      {error && <ErrorLine text={text} code={error} />}
    </div>
  );
}

// ----------------------------------------------------------------------------- contact messages

function MessagesTab({
  locale,
  text,
  onSignedOut,
  notify,
}: {
  locale: "en" | "ur";
  text: Text;
  onSignedOut: () => void;
  notify: Notify;
}) {
  const [status, setStatus] = useState<MessageStatus>("new");
  const [movingId, setMovingId] = useState<string | null>(null);
  const load = useCallback(() => api<{ messages: AdminMessage[] }>(`/api/admin/messages?status=${status}`), [status]);
  const { data, error, loading, reload } = useLoader(load, onSignedOut);

  const labels: Record<MessageStatus, string> = { new: text.statusNew, in_review: text.statusInReview, closed: text.statusClosed };
  const kinds: Record<string, string> = {
    general: text.kindGeneral,
    false_complaint: text.kindFalseComplaint,
    takedown: text.kindTakedown,
  };
  const kindIcons: Record<string, IconName> = { general: "mail", false_complaint: "alert-triangle", takedown: "trash" };
  const moves: Record<MessageStatus, { to: MessageStatus; label: string }[]> = {
    new: [
      { to: "in_review", label: text.markInReview },
      { to: "closed", label: text.markClosed },
    ],
    in_review: [
      { to: "closed", label: text.markClosed },
      { to: "new", label: text.markNew },
    ],
    closed: [{ to: "new", label: text.markNew }],
  };

  async function move(id: string, to: MessageStatus) {
    if (movingId) return;
    setMovingId(id);
    const r = await api(`/api/admin/messages/${id}`, { method: "PATCH", body: { status: to } });
    setMovingId(null);
    if (!r.ok) {
      if (r.status === 401) onSignedOut();
      notify("error", errorText(text, r.code));
      return;
    }
    notify("success", text.messageUpdated);
    reload();
  }

  return (
    <div className="flex flex-col gap-5">
      <Toolbar text={text} onReload={reload} loading={loading && !!data}>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label={text.messageFilter}>
          {(["new", "in_review", "closed"] as MessageStatus[]).map((s) => (
            <FilterPill key={s} active={status === s} onClick={() => setStatus(s)}>
              {labels[s]}
            </FilterPill>
          ))}
        </div>
      </Toolbar>

      {data && data.messages.length > 0 && (
        <p className="text-sm text-ink-3" aria-live="polite">
          {formatMessage(text.itemsCount, { count: data.messages.length })}
        </p>
      )}

      {error && <ErrorPanel message={errorText(text, error)} retryLabel={text.retry} onRetry={reload} />}
      {loading && !data && !error && <CardSkeletons count={2} />}
      {data && data.messages.length === 0 && (
        <EmptyState icon={<Icon name="mail" size={28} />} title={text.messagesEmptyTitle} message={text.messagesEmpty} />
      )}

      {data && data.messages.length > 0 && (
        <ul className="grid items-start gap-4 lg:grid-cols-2">
          {data.messages.map((m) => {
            const current: MessageStatus = (m.status as MessageStatus) in moves ? (m.status as MessageStatus) : "new";
            const badge: BadgeVariant = m.kind === "takedown" ? "overdue" : "neutral";
            return (
              <li key={m.id}>
                <Card interactive>
                  <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant={badge}>
                        <Icon name={kindIcons[m.kind] ?? "mail"} size={12} />
                        {kinds[m.kind] ?? m.kind}
                      </Badge>
                      <span className="flex items-center gap-1.5 text-xs text-ink-3">
                        <Icon name="clock" size={14} />
                        {formatWhen(m.createdAt, locale)}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap rounded-xl bg-surface-2/70 p-3 text-sm leading-relaxed text-ink">{m.message}</p>

                    <dl className="flex flex-col gap-3">
                      <DetailRow icon="mail" label={text.replyContact}>
                        <span dir="ltr" className="break-all">
                          {m.replyContact ?? text.noReplyContact}
                        </span>
                      </DetailRow>
                      {(m.complaintRef || m.complaintId) && (
                        <DetailRow icon="file-text" label={text.aboutComplaint}>
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span dir="ltr" className="break-all font-mono text-xs">
                              {m.complaintRef ?? m.complaintId}
                            </span>
                            {m.complaintId && (
                              <Link
                                href={`/${locale}/complaint/${m.complaintId}`}
                                className="link-underline inline-flex items-center gap-1 text-sm font-medium text-neon"
                              >
                                {text.openComplaint}
                                <Icon name="external-link" size={14} mirror />
                              </Link>
                            )}
                          </span>
                        </DetailRow>
                      )}
                    </dl>

                    <div className="flex flex-wrap gap-2 border-t border-line/60 pt-4">
                      {moves[current].map((mv, index) => (
                        <Button
                          key={mv.to}
                          size="sm"
                          variant={index === 0 ? "primary" : "outline"}
                          onClick={() => void move(m.id, mv.to)}
                          loading={movingId === m.id}
                          disabled={movingId !== null}
                        >
                          {mv.label}
                        </Button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------- audit log

const AUDIT_BADGE: Record<string, BadgeVariant> = {
  complaint_approved: "resolved",
  complaint_rejected: "overdue",
  complaint_marked_duplicate: "overdue",
  sensitive_media_viewed: "verified",
};

function AuditTab({ locale, text, onSignedOut }: { locale: "en" | "ur"; text: Text; onSignedOut: () => void }) {
  const load = useCallback(() => api<{ entries: AuditEntry[] }>("/api/admin/audit"), []);
  const { data, error, loading, reload } = useLoader(load, onSignedOut);
  const actions = text.actions as Record<string, string>;
  const [page, setPage] = useState(1);

  const entries = data?.entries ?? [];
  const pages = Math.max(1, Math.ceil(entries.length / AUDIT_PAGE_SIZE));
  const current = Math.min(page, pages);
  const slice = entries.slice((current - 1) * AUDIT_PAGE_SIZE, current * AUDIT_PAGE_SIZE);
  const pageStatus = formatMessage(text.pageStatus, { page: current, pages });

  const actionBadge = (e: AuditEntry) => (
    <Badge variant={AUDIT_BADGE[e.action] ?? "neutral"}>{actions[e.action] ?? e.action}</Badge>
  );
  const reference = (e: AuditEntry) => e.complaintId ?? e.messageId;

  return (
    <div className="flex flex-col gap-5">
      <Toolbar text={text} onReload={reload} loading={loading && !!data}>
        {data && entries.length > 0 && (
          <p className="text-sm text-ink-3" aria-live="polite">
            {formatMessage(text.itemsCount, { count: entries.length })}
          </p>
        )}
      </Toolbar>

      {error && <ErrorPanel message={errorText(text, error)} retryLabel={text.retry} onRetry={reload} />}
      {loading && !data && !error && (
        <div className="card-surface flex flex-col gap-4 p-5" aria-busy="true">
          {[0, 1, 2, 3, 4].map((n) => (
            <Bone key={n} className="h-5 w-full rounded-md" />
          ))}
        </div>
      )}
      {data && entries.length === 0 && <EmptyState icon={<Icon name="list" size={28} />} title={text.auditEmptyTitle} message={text.auditEmpty} />}

      {data && entries.length > 0 && (
        <>
          {/* Table from the small breakpoint up */}
          <div className="card-surface hidden overflow-hidden sm:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-3/60 text-xs text-ink-3">
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {text.colWhen}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {text.colAdmin}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {text.colAction}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {text.colReference}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {slice.map((e) => (
                    <tr key={e.id} className="border-b border-line/50 transition-colors even:bg-surface-2/40 hover:bg-surface-3/60 last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-3 text-ink-2">{formatWhen(e.createdAt, locale)}</td>
                      <td className="px-4 py-3 text-ink-2" dir="ltr">
                        {e.adminEmail}
                      </td>
                      <td className="px-4 py-3">{actionBadge(e)}</td>
                      <td className="px-4 py-3">
                        {reference(e) ? (
                          <span dir="ltr" className="break-all font-mono text-xs text-ink-3">
                            {reference(e)}
                          </span>
                        ) : (
                          <span className="text-ink-3">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cards on phones */}
          <ul className="flex flex-col gap-3 sm:hidden">
            {slice.map((e) => (
              <li key={e.id} className="card-surface flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {actionBadge(e)}
                  <span className="text-xs text-ink-3">{formatWhen(e.createdAt, locale)}</span>
                </div>
                <p className="break-all text-xs text-ink-2" dir="ltr">
                  {e.adminEmail}
                </p>
                {reference(e) && (
                  <p dir="ltr" className="break-all font-mono text-xs text-ink-3">
                    {reference(e)}
                  </p>
                )}
              </li>
            ))}
          </ul>

          <Pager page={current} pages={pages} onChange={setPage} prevLabel={text.prevPage} nextLabel={text.nextPage} statusLabel={pageStatus} />
        </>
      )}
    </div>
  );
}
