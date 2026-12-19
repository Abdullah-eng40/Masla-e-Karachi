import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BACKOFF_KEY,
  LAST_CHECK_KEY,
  MIN_AUTO_CHECK_GAP_MS,
  NEW_NOTIFICATION_EVENT,
  NOTIFICATIONS_ENABLED_KEY,
  NOTIFICATIONS_KEY,
  STATUS_SEEN_KEY,
  TERMINAL_STATUSES,
  checkForStatusChanges,
  parseNotifications,
  type NewNotificationDetail,
} from "@/components/notifications/notifications";
import { DEVICE_SAVE_KEY, SAVED_CODES_KEY } from "@/components/report/savedCodes";

const CODE_A = "MEK-AB3K-7Q";
const CODE_B = "MEK-CD4M-8R";
const CODE_C = "MEK-EF5N-9S";
const START = new Date("2026-10-18T10:00:00Z").getTime();

interface FakeEvent {
  type: string;
  detail?: unknown;
}

// Minimal in-memory window + localStorage (same idea as tests/unit/device-save.test.ts).
function installFakeWindow() {
  const data = new Map<string, string>();
  const events: FakeEvent[] = [];
  const localStorage = {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  (globalThis as unknown as { window: unknown }).window = {
    localStorage,
    dispatchEvent: (e: FakeEvent) => {
      events.push(e);
      return true;
    },
  };
  (globalThis as unknown as { Event: unknown }).Event ??= class {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
  return { data, events };
}

type ApiItem = { code: string; complaint: { id: string; category: string; status: string } | null };
const item = (code: string, status: string | null): ApiItem => ({
  code,
  complaint: status === null ? null : { id: `id-${code}`, category: "water", status },
});

describe("notifications engine", () => {
  let env: ReturnType<typeof installFakeWindow>;
  let fetchMock: ReturnType<typeof vi.fn>;

  const saveCodes = (...codes: string[]) => env.data.set(SAVED_CODES_KEY, JSON.stringify(codes));
  const setSeen = (seen: Record<string, string>) => env.data.set(STATUS_SEEN_KEY, JSON.stringify(seen));
  const getSeen = () => JSON.parse(env.data.get(STATUS_SEEN_KEY) ?? "{}") as Record<string, string>;
  const notes = () => parseNotifications(env.data.get(NOTIFICATIONS_KEY) ?? null);
  const respondWith = (items: ApiItem[]) =>
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, results: items }) });
  const respondStatus = (status: number) =>
    fetchMock.mockResolvedValueOnce({ ok: false, status, json: async () => ({ ok: false, code: "RATE_LIMITED" }) });
  const sentCodes = (call = 0) => (JSON.parse(fetchMock.mock.calls[call][1].body as string) as { codes: string[] }).codes;
  const newEvents = () => env.events.filter((e) => e.type === NEW_NOTIFICATION_EVENT);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    env = installFakeWindow();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it("uses a 3 minute gap and treats only resolved_community and rejected as terminal", () => {
    expect(MIN_AUTO_CHECK_GAP_MS).toBe(3 * 60 * 1000);
    expect([...TERMINAL_STATUSES].sort()).toEqual(["rejected", "resolved_community"]);
    expect(TERMINAL_STATUSES).not.toContain("resolved_department");
  });

  describe("change detection", () => {
    it("first sight of a code sets the baseline and creates no alert", async () => {
      saveCodes(CODE_A);
      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(getSeen()).toEqual({ [CODE_A]: "published" });
      expect(notes()).toHaveLength(0);
      expect(newEvents()).toHaveLength(0);
    });

    it("a changed status creates exactly one alert with the right from/to and unread = true", async () => {
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondWith([item(CODE_A, "in_progress")]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      const list = notes();
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        code: CODE_A,
        complaintId: `id-${CODE_A}`,
        category: "water",
        fromStatus: "published",
        toStatus: "in_progress",
        read: false,
      });
      expect(getSeen()[CODE_A]).toBe("in_progress");
    });

    it("an unchanged status creates no alert", async () => {
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(notes()).toHaveLength(0);
      expect(newEvents()).toHaveLength(0);
    });

    it("an unknown code (complaint null) keeps its old baseline and creates no alert", async () => {
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondWith([item(CODE_A, null)]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(getSeen()).toEqual({ [CODE_A]: "published" });
      expect(notes()).toHaveLength(0);
    });

    it("keeps at most 50 alerts, newest first", async () => {
      const old = Array.from({ length: 50 }, (_, i) => ({
        id: `old-${i}`,
        code: CODE_B,
        complaintId: "x",
        category: "water",
        fromStatus: "published",
        toStatus: "in_progress",
        at: "2026-01-01T00:00:00.000Z",
        read: true,
      }));
      env.data.set(NOTIFICATIONS_KEY, JSON.stringify(old));
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondWith([item(CODE_A, "in_progress")]);
      await checkForStatusChanges(true);
      const list = notes();
      expect(list).toHaveLength(50);
      expect(list[0].code).toBe(CODE_A);
    });
  });

  describe("which codes are sent", () => {
    it("terminal codes are not in the request body, but resolved_department and codes without a baseline are", async () => {
      saveCodes(CODE_A, CODE_B, CODE_C, "MEK-GH6P-2T", "MEK-JK7Q-3U");
      setSeen({
        [CODE_A]: "resolved_community",
        [CODE_B]: "rejected",
        [CODE_C]: "resolved_department",
        "MEK-GH6P-2T": "published",
        // MEK-JK7Q-3U has no baseline yet
      });
      respondWith([]);
      await checkForStatusChanges(true);
      expect(sentCodes()).toEqual([CODE_C, "MEK-GH6P-2T", "MEK-JK7Q-3U"]);
    });

    it("terminal codes keep their baseline after a check", async () => {
      saveCodes(CODE_A, CODE_B);
      setSeen({ [CODE_A]: "resolved_community", [CODE_B]: "published" });
      respondWith([item(CODE_B, "published")]);
      await checkForStatusChanges(true);
      expect(getSeen()).toEqual({ [CODE_A]: "resolved_community", [CODE_B]: "published" });
    });

    it("a resolved_department code that gets reopened still alerts the owner", async () => {
      saveCodes(CODE_C);
      setSeen({ [CODE_C]: "resolved_department" });
      respondWith([item(CODE_C, "reopened")]);
      await checkForStatusChanges(true);
      expect(notes()[0]).toMatchObject({ fromStatus: "resolved_department", toStatus: "reopened" });
    });

    it("when every code is terminal nothing is fetched and the result is ok", async () => {
      saveCodes(CODE_A, CODE_B);
      setSeen({ [CODE_A]: "resolved_community", [CODE_B]: "rejected" });
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("skipped checks and the gap", () => {
    it("is skipped when alerts are switched off", async () => {
      saveCodes(CODE_A);
      env.data.set(NOTIFICATIONS_ENABLED_KEY, "off");
      expect(await checkForStatusChanges(true)).toBe("skipped");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("is skipped when 'do not save on this device' is on", async () => {
      saveCodes(CODE_A);
      env.data.set(DEVICE_SAVE_KEY, "off");
      expect(await checkForStatusChanges(true)).toBe("skipped");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("is skipped when there are no saved codes", async () => {
      expect(await checkForStatusChanges(true)).toBe("skipped");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("an automatic check inside the gap is skipped; force ignores the gap; after the gap it runs again", async () => {
      saveCodes(CODE_A);
      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges()).toBe("ok");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(MIN_AUTO_CHECK_GAP_MS - 1000);
      expect(await checkForStatusChanges()).toBe("skipped");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(fetchMock).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(MIN_AUTO_CHECK_GAP_MS + 1000);
      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges()).toBe("ok");
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("writes the shared last-check time before the request is answered", async () => {
      saveCodes(CODE_A);
      let during: string | undefined;
      fetchMock.mockImplementationOnce(async () => {
        during = env.data.get(LAST_CHECK_KEY);
        return { ok: true, status: 200, json: async () => ({ results: [] }) };
      });
      await checkForStatusChanges(true);
      expect(during).toBe(String(START));
    });
  });

  describe("back-off after failures", () => {
    const backoff = () => JSON.parse(env.data.get(BACKOFF_KEY) ?? "null") as { failures: number; until: number } | null;

    it("a failure sets the back-off and the next automatic call is skipped; a successful forced call clears it", async () => {
      saveCodes(CODE_A);
      respondStatus(429);
      expect(await checkForStatusChanges()).toBe("failed");
      expect(backoff()).toEqual({ failures: 1, until: START + 2 * MIN_AUTO_CHECK_GAP_MS });

      // past the normal gap but still inside the back-off
      vi.advanceTimersByTime(MIN_AUTO_CHECK_GAP_MS + 1000);
      expect(await checkForStatusChanges()).toBe("skipped");
      expect(fetchMock).toHaveBeenCalledTimes(1);

      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges(true)).toBe("ok");
      expect(backoff()).toBeNull();
    });

    it("waits 3 min x 2^failures, at most 30 minutes", async () => {
      saveCodes(CODE_A);
      const waits: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        respondStatus(503);
        const before = Date.now();
        expect(await checkForStatusChanges(true)).toBe("failed");
        waits.push(backoff()!.until - before);
      }
      const min = 60 * 1000;
      expect(waits).toEqual([6 * min, 12 * min, 24 * min, 30 * min, 30 * min, 30 * min]);
    });

    it("a network error and a server error both count as failures", async () => {
      saveCodes(CODE_A);
      fetchMock.mockRejectedValueOnce(new TypeError("offline"));
      expect(await checkForStatusChanges(true)).toBe("failed");
      expect(backoff()?.failures).toBe(1);
      respondStatus(500);
      expect(await checkForStatusChanges(true)).toBe("failed");
      expect(backoff()?.failures).toBe(2);
    });

    it("an automatic check runs again once the back-off time has passed", async () => {
      saveCodes(CODE_A);
      respondStatus(503);
      await checkForStatusChanges();
      vi.advanceTimersByTime(2 * MIN_AUTO_CHECK_GAP_MS + 1000);
      respondWith([item(CODE_A, "published")]);
      expect(await checkForStatusChanges()).toBe("ok");
      expect(backoff()).toBeNull();
    });

    it("a failed check never creates alerts or changes the baseline", async () => {
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondStatus(503);
      await checkForStatusChanges(true);
      expect(notes()).toHaveLength(0);
      expect(getSeen()).toEqual({ [CODE_A]: "published" });
    });
  });

  describe("new-notification event", () => {
    it("is dispatched once with the right count and the latest alert", async () => {
      saveCodes(CODE_A, CODE_B, CODE_C);
      setSeen({ [CODE_A]: "published", [CODE_B]: "published", [CODE_C]: "published" });
      respondWith([item(CODE_A, "in_progress"), item(CODE_B, "in_progress"), item(CODE_C, "published")]);
      await checkForStatusChanges(true);
      const events = newEvents();
      expect(events).toHaveLength(1);
      const detail = events[0].detail as NewNotificationDetail;
      expect(detail.count).toBe(2);
      expect(detail.latest.code).toBe(CODE_A);
      expect(detail.latest).toEqual(notes()[0]);
    });

    it("is not dispatched when nothing changed", async () => {
      saveCodes(CODE_A);
      setSeen({ [CODE_A]: "published" });
      respondWith([item(CODE_A, "published")]);
      await checkForStatusChanges(true);
      expect(newEvents()).toHaveLength(0);
    });
  });
});
