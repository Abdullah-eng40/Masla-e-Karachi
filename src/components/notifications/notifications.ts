import { SAVED_CODES_KEY, isDeviceSaveEnabled, parseSavedCodes } from "@/components/report/savedCodes";

/**
 * Anonymous "alerts when status changes" (Page 16).
 * There are no accounts, so nothing about a person is stored on the server. The browser remembers
 * the last status it saw for each saved tracking code, asks POST /api/my-complaints for the current
 * status, and when a status is different it writes a notification into localStorage.
 * Everything here runs in the browser only (never import it from server code).
 */

export const NOTIFICATIONS_KEY = "mek_notifications";
export const STATUS_SEEN_KEY = "mek_status_seen";
export const LAST_CHECK_KEY = "mek_notif_last_check";
/** Set to "off" (by the Settings page) to stop checking. Missing = on. */
export const NOTIFICATIONS_ENABLED_KEY = "mek_notifications_enabled";
export const NOTIFICATIONS_EVENT = "mek-notifications-changed";
/** Fired once when a check created fresh alerts. detail = { count, latest } (see NewNotificationDetail). */
export const NEW_NOTIFICATION_EVENT = "mek-new-notification";
/** { failures, until } after failed checks: automatic checks wait until `until` (ms since epoch). */
export const BACKOFF_KEY = "mek_notif_backoff";

const MAX_NOTIFICATIONS = 50;
const MAX_CODES = 30; // must match MAX_CODES in /api/my-complaints
export const MIN_AUTO_CHECK_GAP_MS = 3 * 60 * 1000;
const MAX_BACKOFF_MS = 30 * 60 * 1000;

/**
 * Statuses that can never change again, so their codes are not sent to the server any more.
 * resolved_department is NOT here on purpose: the community can still reopen it, and the owner must be told.
 */
export const TERMINAL_STATUSES: readonly string[] = ["resolved_community", "rejected"];

export interface NewNotificationDetail {
  count: number;
  latest: AppNotification;
}

export interface AppNotification {
  id: string;
  code: string;
  complaintId: string;
  category: string;
  fromStatus: string;
  toStatus: string;
  at: string; // ISO date
  read: boolean;
}

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  if (!isDeviceSaveEnabled()) return; // "do not save on this device" is on
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode / quota: alerts just stop working, nothing breaks */
  }
}

function emit(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_EVENT));
}

/** Raw JSON string of the notification list, for useSyncExternalStore. */
export function readNotificationsRaw(): string {
  try {
    return window.localStorage.getItem(NOTIFICATIONS_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function parseNotifications(raw: string | null): AppNotification[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is AppNotification =>
        !!n &&
        typeof n === "object" &&
        typeof (n as AppNotification).id === "string" &&
        typeof (n as AppNotification).code === "string" &&
        typeof (n as AppNotification).toStatus === "string" &&
        typeof (n as AppNotification).at === "string"
    );
  } catch {
    return [];
  }
}

export function countUnread(raw: string | null): number {
  return parseNotifications(raw).filter((n) => !n.read).length;
}

function saveNotifications(list: AppNotification[]): void {
  writeRaw(NOTIFICATIONS_KEY, JSON.stringify(list.slice(0, MAX_NOTIFICATIONS)));
  emit();
}

export function markAllRead(): void {
  const list = parseNotifications(readNotificationsRaw());
  if (!list.some((n) => !n.read)) return;
  saveNotifications(list.map((n) => ({ ...n, read: true })));
}

export function clearNotifications(): void {
  saveNotifications([]);
}

export function notificationsEnabled(): boolean {
  try {
    return window.localStorage.getItem(NOTIFICATIONS_ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Turns the automatic status checks (and so the alerts) on or off for this browser. */
export function setNotificationsEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.removeItem(NOTIFICATIONS_ENABLED_KEY);
    else window.localStorage.setItem(NOTIFICATIONS_ENABLED_KEY, "off");
  } catch {
    /* ignore */
  }
  emit();
}

/** Forgets every alert, and the "last seen" statuses the alerts were compared against. */
export function clearAllNotificationData(): void {
  try {
    window.localStorage.removeItem(NOTIFICATIONS_KEY);
    window.localStorage.removeItem(STATUS_SEEN_KEY);
    window.localStorage.removeItem(LAST_CHECK_KEY);
    window.localStorage.removeItem(BACKOFF_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

export type CheckOutcome = "ok" | "skipped" | "failed";

/** Waiting time after `failures` failed checks in a row: 3 min x 2^failures, at most 30 min. */
function backoffDelayMs(failures: number): number {
  return Math.min(MAX_BACKOFF_MS, MIN_AUTO_CHECK_GAP_MS * 2 ** failures);
}

function readBackoff(): { failures: number; until: number } {
  const raw = readJson(BACKOFF_KEY);
  if (raw && typeof raw === "object") {
    const { failures, until } = raw as { failures?: unknown; until?: unknown };
    if (typeof failures === "number" && typeof until === "number" && Number.isFinite(failures) && Number.isFinite(until)) {
      return { failures, until };
    }
  }
  return { failures: 0, until: 0 };
}

function clearBackoff(): void {
  try {
    window.localStorage.removeItem(BACKOFF_KEY);
  } catch {
    /* ignore */
  }
}

/** A failed check (network error, 429, 503 or any other error): the next automatic check waits longer each time. */
function recordFailure(): CheckOutcome {
  const failures = readBackoff().failures + 1;
  writeRaw(BACKOFF_KEY, JSON.stringify({ failures, until: Date.now() + backoffDelayMs(failures) }));
  return "failed";
}

interface ApiResult {
  code: string;
  complaint: { id: string; category: string; status: string } | null;
}

/**
 * Compares the saved codes' current statuses with what this browser saw last time and records a
 * notification for every change. The first time a code is seen it only sets the baseline (no alert),
 * so saving an old complaint does not create a fake alert.
 * `force` = a person pressed "Check now", so the 3 minute gap and any back-off after failures are ignored.
 * Codes whose last seen status is terminal (TERMINAL_STATUSES) are not sent again; codes without a baseline always are.
 * Failures (network error, 429, 503, any 5xx) set a back-off (3 min x 2^failures, at most 30 min); a success clears it.
 */
export async function checkForStatusChanges(force = false): Promise<CheckOutcome> {
  if (!notificationsEnabled() || !isDeviceSaveEnabled()) return "skipped";

  const codes = parseSavedCodes(
    (() => {
      try {
        return window.localStorage.getItem(SAVED_CODES_KEY);
      } catch {
        return null;
      }
    })()
  ).slice(-MAX_CODES);
  if (codes.length === 0) return "skipped";

  if (!force) {
    const last = Number(readJson(LAST_CHECK_KEY));
    if (Number.isFinite(last) && Date.now() - last < MIN_AUTO_CHECK_GAP_MS) return "skipped";
    if (readBackoff().until > Date.now()) return "skipped";
  }

  const seenRaw = readJson(STATUS_SEEN_KEY);
  const seen: Record<string, string> =
    seenRaw && typeof seenRaw === "object" && !Array.isArray(seenRaw) ? { ...(seenRaw as Record<string, string>) } : {};

  // Terminal codes keep their baseline but are not asked about again.
  const nextSeen: Record<string, string> = {};
  const toSend: string[] = [];
  for (const code of codes) {
    if (seen[code] && TERMINAL_STATUSES.includes(seen[code])) nextSeen[code] = seen[code];
    else toSend.push(code);
  }
  if (toSend.length === 0) {
    emit(); // nothing can change any more: lets a waiting page stop its "checking..." state
    return "ok";
  }

  writeRaw(LAST_CHECK_KEY, String(Date.now())); // before the fetch, so a second tab does not check at the same time

  let results: ApiResult[];
  try {
    const res = await fetch("/api/my-complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ codes: toSend }),
    });
    const data = (await res.json().catch(() => ({}))) as { results?: ApiResult[] };
    if (!res.ok || !Array.isArray(data.results)) return recordFailure();
    results = data.results;
  } catch {
    return recordFailure();
  }
  clearBackoff();

  const fresh: AppNotification[] = [];
  const now = new Date().toISOString();

  for (const item of results) {
    if (!item.complaint) {
      // Keep the old baseline: a temporary lookup problem must not create a false alert later.
      if (seen[item.code]) nextSeen[item.code] = seen[item.code];
      continue;
    }
    const previous = seen[item.code];
    const current = item.complaint.status;
    nextSeen[item.code] = current;
    if (previous && previous !== current) {
      fresh.push({
        id: `${item.code}:${now}:${current}`,
        code: item.code,
        complaintId: item.complaint.id,
        category: item.complaint.category,
        fromStatus: previous,
        toStatus: current,
        at: now,
        read: false,
      });
    }
  }

  writeRaw(STATUS_SEEN_KEY, JSON.stringify(nextSeen));
  if (fresh.length > 0) {
    saveNotifications([...fresh, ...parseNotifications(readNotificationsRaw())]);
    const detail: NewNotificationDetail = { count: fresh.length, latest: fresh[0] };
    window.dispatchEvent(new CustomEvent<NewNotificationDetail>(NEW_NOTIFICATION_EVENT, { detail }));
  } else {
    emit(); // lets a waiting page stop its "checking..." state
  }
  return "ok";
}
