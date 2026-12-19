"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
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
  buttonBase,
  buttonSizes,
  buttonVariants,
  cn,
  type IconName,
} from "@/components/ui";
import {
  DropZone,
  Bone,
  ErrorPanel,
  FilterPill,
  OfflineBanner,
  SecretInput,
  SecureCard,
  StatCard,
  StatCardSkeleton,
  StyledSelect,
  ToastViewport,
  useToasts,
} from "@/components/dashboard";
import { CATEGORIES } from "@/components/report/CategoryStep";
import { STATUS_META, formatDaysAgo, type ComplaintStatus } from "@/components/complaint/types";
import EmptyState from "../../_components/EmptyState";

const TOKEN_KEY = "mek_official_token"; // sessionStorage: gone when the tab closes
const TOKEN_EVENT = "mek-official-token-changed";
const NOTE_MAX = 300;

interface OfficialAuthority {
  slug: string;
  nameEn: string;
  nameUr: string;
  shortName: string;
}

interface OfficialComplaint {
  id: string;
  category: string;
  description: string;
  areaName: string;
  townName: string;
  photoUrl: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
  affectedCount: number;
  isSensitive: boolean;
  authority: OfficialAuthority | null;
}

type StatusFilter = "action" | "in_progress" | "overdue" | "all";
type Bilingual = { en: string; ur: string };

const ERRORS: Record<string, Bilingual> = {
  UNAUTHORIZED: { en: "Wrong access token.", ur: "رسائی ٹوکن درست نہیں۔" },
  NOT_CONFIGURED: { en: "Official access is not set up on this server yet.", ur: "اس سرور پر افسر رسائی ابھی سیٹ اپ نہیں۔" },
  RATE_LIMITED: { en: "Too many attempts. Try again later.", ur: "بہت زیادہ کوششیں۔ کچھ دیر بعد دوبارہ کوشش کریں۔" },
  NOT_ALLOWED_STATE: {
    en: "This complaint changed meanwhile. The list was reloaded.",
    ur: "یہ شکایت دوران میں بدل گئی۔ فہرست دوبارہ لوڈ کر دی گئی ہے۔",
  },
  NOTE_REQUIRED: { en: "Please write a reply.", ur: "براہِ کرم جواب لکھیں۔" },
  INVALID_PHOTO: { en: "That photo cannot be used. Upload it again.", ur: "یہ تصویر استعمال نہیں ہو سکتی۔ دوبارہ اپ لوڈ کریں۔" },
  INVALID_FILE: { en: "This file cannot be used. Use a JPG or PNG photo.", ur: "یہ فائل قابلِ استعمال نہیں۔ JPG یا PNG تصویر دیں۔" },
  FILE_TOO_LARGE: { en: "The photo is larger than 15 MB.", ur: "تصویر 15 MB سے بڑی ہے۔" },
};

function subscribeToken(onChange: () => void) {
  window.addEventListener(TOKEN_EVENT, onChange);
  return () => window.removeEventListener(TOKEN_EVENT, onChange);
}
function readToken(): string {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}
function writeToken(value: string) {
  try {
    if (value) window.sessionStorage.setItem(TOKEN_KEY, value);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(TOKEN_EVENT));
}
// null on the server so the first client render matches the server HTML.
function getServerToken(): null {
  return null;
}

/**
 * Official dashboard: an officer sees the open problems of their own authority, replies to citizens
 * (the reply goes on the complaint's timeline, which the reporter reads on the Track page) and changes
 * the status. Access: the officer's own token, kept only in this tab's sessionStorage.
 * Resolving needs an after-photo as proof.
 */
export default function OfficialDashboard({ locale }: { locale: "en" | "ur" }) {
  const isUrdu = locale === "ur";
  const tr = useCallback((e: Bilingual) => (isUrdu ? e.ur : e.en), [isUrdu]);
  const errorText = useCallback(
    (code: string | undefined, fallback: Bilingual) => tr(code && ERRORS[code] ? ERRORS[code] : fallback),
    [tr]
  );

  const token = useSyncExternalStore<string | null>(subscribeToken, readToken, getServerToken);
  const toasts = useToasts();
  const pushToast = toasts.push;

  const [tokenInput, setTokenInput] = useState("");
  const [complaints, setComplaints] = useState<OfficialComplaint[] | null>(null);
  const [authorities, setAuthorities] = useState<OfficialAuthority[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [authorityFilter, setAuthorityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("action");
  const [openId, setOpenId] = useState<string | null>(null);

  // Load the list whenever the token is (re)entered or the list is reloaded.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/official/complaints", { method: "POST", headers: { "x-official-token": token } });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          complaints?: OfficialComplaint[];
          authorities?: OfficialAuthority[];
        };
        if (cancelled) return;
        setLoadedKey(reloadKey);
        if (!res.ok || !data.ok || !data.complaints) {
          if (res.status === 401) writeToken("");
          setComplaints(null);
          setLoadError(errorText(data.code, { en: "Could not load complaints.", ur: "شکایات لوڈ نہیں ہو سکیں۔" }));
          return;
        }
        setLoadError(null);
        setComplaints(data.complaints);
        setAuthorities(data.authorities ?? []);
      } catch {
        if (cancelled) return;
        setLoadedKey(reloadKey);
        setComplaints(null);
        setLoadError(tr({ en: "Network problem. Please try again.", ur: "نیٹ ورک کا مسئلہ۔ دوبارہ کوشش کریں۔" }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey, errorText, tr]);

  const visible = useMemo(() => {
    if (!complaints) return [];
    const list = complaints.filter((c) => {
      if (authorityFilter !== "all" && c.authority?.slug !== authorityFilter) return false;
      if (statusFilter === "action") return c.status !== "in_progress";
      if (statusFilter === "in_progress") return c.status === "in_progress";
      if (statusFilter === "overdue") return c.isOverdue;
      return true;
    });
    // Overdue items first; the server order is kept inside each group.
    return [...list].sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue));
  }, [complaints, authorityFilter, statusFilter]);

  const counts = useMemo(() => {
    const list = complaints ?? [];
    return {
      action: list.filter((c) => c.status !== "in_progress").length,
      in_progress: list.filter((c) => c.status === "in_progress").length,
      overdue: list.filter((c) => c.isOverdue).length,
      all: list.length,
    };
  }, [complaints]);

  function signIn() {
    const value = tokenInput.trim();
    if (!value) {
      setLoadError(tr(ERRORS.UNAUTHORIZED));
      return;
    }
    setLoadError(null);
    setTokenInput("");
    writeToken(value);
  }

  function signOut() {
    writeToken("");
    setComplaints(null);
    setLoadedKey(-1);
    setOpenId(null);
  }

  function afterAction(done: string) {
    pushToast("success", done);
    setOpenId(null);
    setReloadKey((k) => k + 1);
  }

  // ------------------------------------------------------------------ checking the tab
  if (token === null) {
    return (
      <div className="mx-auto w-full max-w-md" aria-busy="true">
        <div className="card-surface flex flex-col items-center gap-5 p-8">
          <Bone className="rounded-full h-16 w-16" />
          <Bone className="rounded-md h-6 w-48" />
          <Bone className="h-12 w-full rounded-xl" />
          <Bone className="h-11 w-full rounded-xl" />
          <span className="sr-only">{tr({ en: "Loading...", ur: "لوڈ ہو رہا ہے..." })}</span>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ signed out
  if (!token) {
    return (
      <SecureCard
        title={tr({ en: "Officer sign-in", ur: "افسر لاگ اِن" })}
        description={tr({
          en: "Enter the access token issued to your department. It is tied to one authority.",
          ur: "اپنے محکمے کا جاری کردہ رسائی ٹوکن درج کریں۔ یہ ایک ہی ادارے سے منسلک ہوتا ہے۔",
        })}
        footnote={tr({
          en: "The token stays in this browser tab only and is removed when you close it.",
          ur: "ٹوکن صرف اسی براؤزر ٹیب میں رہتا ہے اور ٹیب بند کرنے پر ہٹ جاتا ہے۔",
        })}
      >
        <div className="flex flex-col gap-4">
          <SecretInput
            label={tr({ en: "Access token", ur: "رسائی ٹوکن" })}
            hint={tr({
              en: "Given to verified department officers by the website team.",
              ur: "ویب سائٹ ٹیم کی طرف سے تصدیق شدہ افسران کو دیا جاتا ہے۔",
            })}
            value={tokenInput}
            error={loadError ?? undefined}
            onChange={setTokenInput}
            onEnter={signIn}
            showLabel={tr({ en: "Show", ur: "دکھائیں" })}
            hideLabel={tr({ en: "Hide", ur: "چھپائیں" })}
          />
          <Button onClick={signIn} fullWidth size="lg">
            {tr({ en: "Open dashboard", ur: "ڈیش بورڈ کھولیں" })}
            <Icon name="arrow-right" size={18} mirror />
          </Button>
        </div>
      </SecureCard>
    );
  }

  // ------------------------------------------------------------------ signed in
  const refreshing = loadedKey !== reloadKey;
  const firstLoad = complaints === null && !loadError;
  const singleAuthority = authorities.length === 1 ? authorities[0] : null;
  const loc = locale;

  const emptyMessage =
    counts.all === 0
      ? tr({ en: "There are no open complaints for your authority right now.", ur: "اس وقت آپ کے ادارے کی کوئی کھلی شکایت نہیں۔" })
      : tr({ en: "Nothing matches these filters. Try a different filter.", ur: "ان فلٹرز سے کچھ نہیں ملا۔ کوئی اور فلٹر آزمائیں۔" });

  return (
    <div className="flex flex-col gap-6">
      <OfflineBanner
        message={tr({
          en: "You appear to be offline. Replies and status changes will not save until you reconnect.",
          ur: "آپ آف لائن لگتے ہیں۔ دوبارہ جڑنے تک جوابات اور صورتِ حال کی تبدیلیاں محفوظ نہیں ہوں گی۔",
        })}
      />

      {/* Workspace bar */}
      <div className="card-surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
            <Icon name="shield-check" size={22} />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-ink">{tr({ en: "Officer workspace", ur: "افسر ورک اسپیس" })}</p>
            <p className="truncate text-sm text-ink-3">
              {singleAuthority
                ? isUrdu
                  ? singleAuthority.nameUr
                  : singleAuthority.nameEn
                : tr({ en: "Complaints assigned to your authority", ur: "آپ کے ادارے کو سونپی گئی شکایات" })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)} loading={refreshing && !firstLoad}>
            {!(refreshing && !firstLoad) && <Icon name="refresh" size={16} />}
            {tr({ en: "Reload", ur: "دوبارہ لوڈ" })}
          </Button>
          <Button variant="ghost" size="sm" onClick={signOut}>
            {tr({ en: "Sign out", ur: "باہر نکلیں" })}
          </Button>
        </div>
      </div>

      {/* Numbers */}
      <section aria-label={tr({ en: "Summary", ur: "خلاصہ" })} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {firstLoad ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <StatCard label={tr({ en: "Open complaints", ur: "کھلی شکایات" })} value={counts.all} locale={loc} icon="inbox" />
            <StatCard label={tr({ en: "Needs action", ur: "کارروائی درکار" })} value={counts.action} locale={loc} icon="megaphone" tone="warn" />
            <StatCard label={tr({ en: "In progress", ur: "کام جاری" })} value={counts.in_progress} locale={loc} icon="clock" tone="neon" />
            <StatCard label={tr({ en: "Overdue", ur: "تاخیر کا شکار" })} value={counts.overdue} locale={loc} icon="alert-triangle" tone="danger" />
          </>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label={tr({ en: "Filter complaints", ur: "شکایات فلٹر کریں" })}>
          <FilterPill active={statusFilter === "action"} onClick={() => setStatusFilter("action")} count={counts.action}>
            {tr({ en: "Needs action", ur: "کارروائی درکار" })}
          </FilterPill>
          <FilterPill active={statusFilter === "in_progress"} onClick={() => setStatusFilter("in_progress")} count={counts.in_progress}>
            {tr({ en: "In progress", ur: "کام جاری" })}
          </FilterPill>
          <FilterPill active={statusFilter === "overdue"} onClick={() => setStatusFilter("overdue")} count={counts.overdue} tone="danger">
            {tr({ en: "Overdue", ur: "تاخیر" })}
          </FilterPill>
          <FilterPill active={statusFilter === "all"} onClick={() => setStatusFilter("all")} count={counts.all}>
            {tr({ en: "All open", ur: "تمام کھلی" })}
          </FilterPill>
          {authorities.length > 1 && (
            <StyledSelect
              label={tr({ en: "Authority", ur: "ادارہ" })}
              value={authorityFilter}
              onChange={setAuthorityFilter}
              className="min-w-44 shrink-0"
            >
              <option value="all">{tr({ en: "All authorities", ur: "تمام ادارے" })}</option>
              {authorities.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.shortName}
                </option>
              ))}
            </StyledSelect>
          )}
        </div>
        {complaints !== null && visible.length > 0 && (
          <p className="text-sm text-ink-3" aria-live="polite">
            {tr({
              en: `Showing ${visible.length} of ${counts.all}. Overdue complaints are listed first.`,
              ur: `${counts.all} میں سے ${visible.length} دکھائی جا رہی ہیں۔ تاخیر والی شکایات سب سے اوپر ہیں۔`,
            })}
          </p>
        )}
      </div>

      {/* List states */}
      {loadError && (
        <ErrorPanel message={loadError} retryLabel={tr({ en: "Try again", ur: "دوبارہ کوشش کریں" })} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      {firstLoad && (
        <div className="flex flex-col gap-4" aria-busy="true">
          {[0, 1, 2].map((n) => (
            <div key={n} className="card-surface flex gap-4 p-4">
              <Bone className="rounded-xl hidden h-20 w-28 shrink-0 sm:block" />
              <div className="flex flex-1 flex-col gap-3">
                <Bone className="rounded-md h-5 w-2/5" />
                <Bone className="rounded-md h-4 w-3/5" />
                <Bone className="rounded-md h-4 w-full" />
                <Bone className="h-9 w-44 rounded-xl" />
              </div>
            </div>
          ))}
          <span className="sr-only">{tr({ en: "Loading...", ur: "لوڈ ہو رہا ہے..." })}</span>
        </div>
      )}

      {complaints !== null && visible.length === 0 && (
        <EmptyState
          icon={<Icon name="check-circle" size={28} />}
          title={tr({ en: "Nothing here right now.", ur: "اس وقت یہاں کچھ نہیں۔" })}
          message={emptyMessage}
        />
      )}

      {visible.length > 0 && (
        <ul className="flex flex-col gap-4">
          {visible.map((c) => (
            <li key={c.id}>
              <ComplaintRow
                complaint={c}
                locale={locale}
                token={token}
                open={openId === c.id}
                onToggle={() => setOpenId(openId === c.id ? null : c.id)}
                onDone={afterAction}
                onStale={() => setReloadKey((k) => k + 1)}
                errorText={errorText}
              />
            </li>
          ))}
        </ul>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-line/60 bg-surface-1/60 px-4 py-3 text-xs leading-relaxed text-ink-3">
        <Icon name="info" size={16} className="mt-1" />
        <span>
          {tr({
            en: "Replies appear on the complaint's timeline, which the reporter sees on the Track page. Write nothing private in them. Sensitive complaints show no photo, description or exact area here.",
            ur: "جوابات شکایت کی ٹائم لائن پر آتے ہیں جو شکایت کنندہ ٹریک صفحے پر دیکھتا ہے۔ ان میں کوئی نجی بات نہ لکھیں۔ حساس شکایات میں یہاں تصویر، تفصیل یا عین علاقہ نہیں دکھایا جاتا۔",
          })}
        </span>
      </p>

      <ToastViewport items={toasts.items} onDismiss={toasts.dismiss} dismissLabel={tr({ en: "Dismiss", ur: "بند کریں" })} />
    </div>
  );
}

function Meta({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon name={icon} size={15} className="text-ink-3" />
      <span>{children}</span>
    </span>
  );
}

interface RowProps {
  complaint: OfficialComplaint;
  locale: "en" | "ur";
  token: string;
  open: boolean;
  onToggle: () => void;
  onDone: (message: string) => void;
  onStale: () => void;
  errorText: (code: string | undefined, fallback: Bilingual) => string;
}

function ComplaintRow({ complaint: c, locale, token, open, onToggle, onDone, onStale, errorText }: RowProps) {
  const isUrdu = locale === "ur";
  const tr = (e: Bilingual) => (isUrdu ? e.ur : e.en);
  const category = CATEGORIES.find((x) => x.id === c.category);
  const meta = STATUS_META[c.status as ComplaintStatus];
  const isPublic = !c.isSensitive;

  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"reply" | "resolve" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const alreadyInProgress = c.status === "in_progress";
  const panelId = `panel-${c.id}`;

  async function patch(status: "in_progress" | "resolved_department", afterPhotoPath?: string) {
    const res = await fetch(`/api/complaints/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-official-token": token },
      body: JSON.stringify({ action: "department_update", status, note: note.trim() || undefined, afterPhotoPath }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string };
    return { ok: res.ok && data.ok === true, code: data.code, status: res.status };
  }

  async function reply() {
    setError(null);
    if (alreadyInProgress && !note.trim()) {
      setError(errorText("NOTE_REQUIRED", { en: "Please write a reply.", ur: "براہِ کرم جواب لکھیں۔" }));
      return;
    }
    setBusy("reply");
    try {
      const result = await patch("in_progress");
      if (!result.ok) {
        setError(errorText(result.code, { en: "Could not save. Try again.", ur: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔" }));
        if (result.code === "NOT_ALLOWED_STATE") onStale();
        return;
      }
      onDone(tr({ en: "Saved: the complaint is now In Progress.", ur: "محفوظ ہو گیا: شکایت اب 'کام جاری ہے' میں ہے۔" }));
    } catch {
      setError(tr({ en: "Network problem. Please try again.", ur: "نیٹ ورک کا مسئلہ۔ دوبارہ کوشش کریں۔" }));
    } finally {
      setBusy(null);
    }
  }

  function askToResolve() {
    setError(null);
    if (!file) {
      setError(tr({ en: "Add an after-photo as proof first.", ur: "پہلے ثبوت کے طور پر بعد کی تصویر لگائیں۔" }));
      return;
    }
    setConfirmOpen(true);
  }

  async function resolve() {
    setError(null);
    if (!file) {
      setConfirmOpen(false);
      setError(tr({ en: "Add an after-photo as proof first.", ur: "پہلے ثبوت کے طور پر بعد کی تصویر لگائیں۔" }));
      return;
    }
    setBusy("resolve");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("complaintId", c.id);
      form.append("purpose", "department_after_photo");
      const up = await fetch("/api/upload", { method: "POST", headers: { "x-official-token": token }, body: form });
      const upData = (await up.json().catch(() => ({}))) as { ok?: boolean; code?: string; path?: string };
      if (!up.ok || !upData.ok || !upData.path) {
        setConfirmOpen(false);
        setError(errorText(upData.code, { en: "Photo upload failed. Try again.", ur: "تصویر اپ لوڈ نہیں ہو سکی۔ دوبارہ کوشش کریں۔" }));
        return;
      }
      const result = await patch("resolved_department", upData.path);
      if (!result.ok) {
        setConfirmOpen(false);
        setError(errorText(result.code, { en: "Could not save. Try again.", ur: "محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔" }));
        if (result.code === "NOT_ALLOWED_STATE") onStale();
        return;
      }
      setConfirmOpen(false);
      onDone(tr({ en: "Saved: marked as resolved. Citizens can now confirm.", ur: "محفوظ ہو گیا: حل شدہ نشان زد۔ اب شہری تصدیق کر سکتے ہیں۔" }));
    } catch {
      setConfirmOpen(false);
      setError(tr({ en: "Network problem. Please try again.", ur: "نیٹ ورک کا مسئلہ۔ دوبارہ کوشش کریں۔" }));
    } finally {
      setBusy(null);
    }
  }

  const categoryLabel = category ? (isUrdu ? category.labelUr : category.labelEn) : c.category;

  return (
    <Card accent={c.isOverdue ? "red" : "none"} interactive={!open}>
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex gap-4">
          {c.photoUrl && (
            <div className="relative hidden h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-2 sm:block">
              <Image src={c.photoUrl} alt="" fill sizes="128px" className="object-cover" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-3 text-neon" aria-hidden="true">
                <CategoryIcon id={c.category} size={18} />
              </span>
              <span className="text-base font-semibold text-ink">{categoryLabel}</span>
              {meta && <Badge variant={meta.variant}>{isUrdu ? meta.labelUr : meta.labelEn}</Badge>}
              {c.isOverdue && (
                <Badge variant="overdue">
                  <Icon name="clock" size={12} />
                  {tr({ en: "Overdue", ur: "تاخیر" })}
                </Badge>
              )}
              {c.isSensitive && (
                <Badge variant="verified">
                  <Icon name="shield-alert" size={12} />
                  {tr({ en: "Sensitive", ur: "حساس" })}
                </Badge>
              )}
            </div>

            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink-3">
              <Meta icon="map-pin">{c.isSensitive ? c.townName : `${c.areaName} · ${c.townName}`}</Meta>
              <Meta icon="clock">
                {tr({ en: "Reported", ur: "رپورٹ" })} {formatDaysAgo(c.createdAt, isUrdu)}
              </Meta>
              <Meta icon="users">{tr({ en: `${c.affectedCount} affected`, ur: `${c.affectedCount} متاثر` })}</Meta>
              {c.authority && <Meta icon="building">{c.authority.shortName}</Meta>}
            </p>

            {c.description && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-2">{c.description}</p>}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant={open ? "outline" : "primary"} size="sm" onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
            <Icon name={open ? "close" : "send"} size={16} />
            {open ? tr({ en: "Close", ur: "بند کریں" }) : tr({ en: "Reply / change status", ur: "جواب / حالت بدلیں" })}
          </Button>
          {isPublic && (
            <Link href={`/${locale}/complaint/${c.id}`} className={cn(buttonBase, buttonVariants.outline, buttonSizes.sm)}>
              {tr({ en: "Public page", ur: "عوامی صفحہ" })}
              <Icon name="external-link" size={15} mirror />
            </Link>
          )}
        </div>

        {open && (
          <div id={panelId} className="flex flex-col gap-5 rounded-xl border border-line bg-surface-2/60 p-4 sm:p-5 motion-safe:animate-fade-up">
            <section className="flex flex-col gap-3" aria-label={tr({ en: "Reply to the reporter", ur: "شکایت کنندہ کو جواب" })}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon name="send" size={16} className="text-neon" />
                {tr({ en: "Reply", ur: "جواب" })}
              </h3>
              <Input
                multiline
                label={tr({ en: "Reply (the reporter sees it on the Track page)", ur: "جواب (شکایت کنندہ اسے ٹریک صفحے پر دیکھے گا)" })}
                hint={`${note.trim().length}/${NOTE_MAX}`}
                rows={3}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div>
                <Button size="sm" onClick={() => void reply()} loading={busy === "reply"} disabled={busy !== null}>
                  {alreadyInProgress
                    ? tr({ en: "Post reply", ur: "جواب بھیجیں" })
                    : tr({ en: "Reply and mark In Progress", ur: "جواب دیں اور 'کام جاری ہے' کریں" })}
                </Button>
              </div>
            </section>

            <section className="flex flex-col gap-3 border-t border-line/70 pt-5" aria-label={tr({ en: "Resolve with proof", ur: "ثبوت کے ساتھ حل کریں" })}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Icon name="check-circle" size={16} className="text-neon" />
                {tr({ en: "Resolve with proof", ur: "ثبوت کے ساتھ حل کریں" })}
              </h3>
              <DropZone
                file={file}
                onFile={(f) => {
                  setFile(f);
                  setError(null);
                }}
                label={tr({ en: "Proof: after-photo (required to resolve)", ur: "ثبوت: بعد کی تصویر (حل کرنے کے لیے لازمی)" })}
                title={tr({ en: "Add the after-photo", ur: "بعد کی تصویر شامل کریں" })}
                hint={tr({ en: "JPG, PNG or WebP, up to 15 MB. Tap or drop a photo here.", ur: "JPG، PNG یا WebP، زیادہ سے زیادہ 15 MB۔ تصویر منتخب کریں یا یہاں چھوڑیں۔" })}
                removeLabel={tr({ en: "Remove photo", ur: "تصویر ہٹائیں" })}
                disabled={busy !== null}
              />
              <div>
                <Button variant="action" size="sm" onClick={askToResolve} disabled={busy !== null}>
                  <Icon name="check" size={16} />
                  {tr({ en: "Mark as resolved", ur: "حل شدہ نشان زد کریں" })}
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-ink-3">
                {tr({
                  en: "Citizens nearby can still vote that it is not fixed, which reopens the complaint.",
                  ur: "آس پاس کے شہری اب بھی ووٹ دے سکتے ہیں کہ مسئلہ حل نہیں ہوا، جس پر شکایت دوبارہ کھل جاتی ہے۔",
                })}
              </p>
            </section>

            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                <Icon name="alert-triangle" size={16} className="mt-1" />
                <span>{error}</span>
              </p>
            )}
          </div>
        )}
      </CardContent>

      <Modal
        open={confirmOpen}
        onClose={() => {
          if (busy === null) setConfirmOpen(false);
        }}
        size="sm"
        title={tr({ en: "Mark this complaint as resolved?", ur: "کیا اس شکایت کو حل شدہ نشان زد کریں؟" })}
        description={tr({
          en: "The after-photo is attached as proof. Citizens nearby can then confirm the fix or vote that it is not fixed.",
          ur: "بعد کی تصویر ثبوت کے طور پر لگائی جائے گی۔ پھر آس پاس کے شہری حل کی تصدیق کر سکتے ہیں یا ووٹ دے سکتے ہیں کہ مسئلہ حل نہیں ہوا۔",
        })}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)} disabled={busy !== null}>
              {tr({ en: "Cancel", ur: "منسوخ کریں" })}
            </Button>
            <Button size="sm" onClick={() => void resolve()} loading={busy === "resolve"}>
              {tr({ en: "Mark as resolved", ur: "حل شدہ نشان زد کریں" })}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">{categoryLabel}</p>
      </Modal>
    </Card>
  );
}
