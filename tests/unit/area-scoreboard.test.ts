import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * FakeSupabase does not support .or(), which the area filter needs, so this test uses a tiny
 * recording stub: every query is a thenable that remembers its filters and answers from a table of rows.
 */
interface Row {
  status: string;
  is_sensitive: boolean;
  is_overdue: boolean;
  area_name: string;
  town_name: string;
  created_at: string;
}

const state = vi.hoisted(() => ({ rows: [] as unknown[], fail: false, calls: [] as string[] }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      let head = false;
      let statuses: string[] | null = null;
      let sensitive: boolean | null = null;
      let overdue: boolean | null = null;
      let area: string | null = null;
      let ascending: boolean | null = null;
      let max = Infinity;
      const q = {
        select(_c: string, opts?: { head?: boolean }) {
          head = Boolean(opts?.head);
          return q;
        },
        in(_c: string, v: string[]) {
          statuses = v;
          return q;
        },
        eq(c: string, v: boolean) {
          if (c === "is_sensitive") sensitive = v;
          if (c === "is_overdue") overdue = v;
          return q;
        },
        or(filter: string) {
          state.calls.push(filter);
          area = /"([^"]*)"/.exec(filter)?.[1] ?? null;
          return q;
        },
        order(_c: string, o: { ascending: boolean }) {
          ascending = o.ascending;
          return q;
        },
        limit(n: number) {
          max = n;
          return q;
        },
        then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
          if (state.fail) return Promise.resolve({ data: null, error: new Error("db down"), count: null }).then(resolve, reject);
          let rows = (state.rows as Row[]).filter(
            (r) =>
              (statuses === null || statuses.includes(r.status)) &&
              (sensitive === null || r.is_sensitive === sensitive) &&
              (overdue === null || r.is_overdue === overdue) &&
              (area === null || r.area_name === area || r.town_name === area)
          );
          if (ascending !== null) rows = [...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : 1) * (ascending ? 1 : -1));
          const result = head
            ? { data: null, error: null, count: rows.length }
            : { data: rows.slice(0, max), error: null, count: rows.length };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return q;
    },
  }),
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { daysSince, getAreaScoreboardResult } from "@/app/_lib/data";

const row = (over: Partial<Row>): Row => ({
  status: "published",
  is_sensitive: false,
  is_overdue: false,
  area_name: "Gulshan",
  town_name: "Gulshan Town",
  created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  ...over,
});

beforeEach(() => {
  state.rows = [];
  state.fail = false;
  state.calls = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("daysSince", () => {
  it("counts whole days, never negative, null for bad input", () => {
    const now = Date.parse("2026-10-12T12:00:00Z");
    expect(daysSince("2026-10-09T13:00:00Z", now)).toBe(2);
    expect(daysSince("2026-10-13T00:00:00Z", now)).toBe(0);
    expect(daysSince("nonsense", now)).toBeNull();
    expect(daysSince(null, now)).toBeNull();
  });
});

describe("area scoreboard", () => {
  it("counts open, resolved, overdue and the oldest open complaint", async () => {
    const day = 86_400_000;
    state.rows = [
      row({ created_at: new Date(Date.now() - 3 * day).toISOString() }),
      row({ status: "in_progress", is_overdue: true, created_at: new Date(Date.now() - 12 * day).toISOString() }),
      row({ status: "reopened", is_overdue: true, created_at: new Date(Date.now() - 9 * day).toISOString() }),
      row({ status: "resolved_department", created_at: new Date(Date.now() - 40 * day).toISOString() }),
      row({ status: "resolved_community" }),
    ];
    const { data, unavailable } = await getAreaScoreboardResult("Gulshan");
    expect(unavailable).toBe(false);
    expect(data).toEqual({ open: 3, resolved: 2, overdue: 2, oldestOpenDays: 12 });
  });

  it("does not count sensitive, unapproved/hidden or other-area complaints", async () => {
    state.rows = [
      row({ is_sensitive: true, is_overdue: true }),
      row({ status: "pending_review" }),
      row({ status: "rejected" }),
      row({ area_name: "Clifton", town_name: "Clifton Town" }),
      row({ status: "resolved_department", is_sensitive: true }),
    ];
    const { data } = await getAreaScoreboardResult("Gulshan");
    expect(data).toEqual({ open: 0, resolved: 0, overdue: 0, oldestOpenDays: null });
  });

  it("resolved complaints are not overdue and not the 'oldest open'", async () => {
    state.rows = [row({ status: "resolved_department", is_overdue: true, created_at: "2020-01-01T00:00:00Z" })];
    const { data } = await getAreaScoreboardResult("Gulshan");
    expect(data).toMatchObject({ open: 0, resolved: 1, overdue: 0, oldestOpenDays: null });
  });

  it("an empty area shows real zeros (available, not unavailable)", async () => {
    expect(await getAreaScoreboardResult("Nowhere")).toEqual({
      data: { open: 0, resolved: 0, overdue: 0, oldestOpenDays: null },
      unavailable: false,
    });
  });

  it("matches the town name too, like the area page list", async () => {
    state.rows = [row({ area_name: "Block 5", town_name: "Gulshan" })];
    expect((await getAreaScoreboardResult("Gulshan")).data.open).toBe(1);
  });

  it("a database failure is flagged unavailable, not shown as zeros", async () => {
    state.fail = true;
    const result = await getAreaScoreboardResult("Gulshan");
    expect(result.unavailable).toBe(true);
  });

  it("the area value is quoted safely inside the or() filter", async () => {
    await getAreaScoreboardResult('Bad",name');
    expect(state.calls[0]).toContain('area_name.eq."Bad ,name"');
  });
});
