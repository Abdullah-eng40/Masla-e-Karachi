import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { getComplaintList, getHomeStats } from "@/app/_lib/data";

let fake: FakeSupabase;
let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("database down is not shown as 'no data'", () => {
  it("home stats say unavailable (not real zeros) when the database fails, and the error is logged", async () => {
    fake.failNext("complaints", "select");
    const stats = await getHomeStats();
    expect(stats.unavailable).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith("[data:getHomeStats]", expect.any(String));
  });

  it("home stats are a real zero (available) when the database answers with no complaints", async () => {
    expect(await getHomeStats()).toEqual({ reported: 0, resolved: 0, unavailable: false });
  });

  it("a failed list page is flagged unavailable and the error is logged", async () => {
    const { getComplaintPage } = await import("@/app/_lib/data");
    fake.failNext("complaints", "select");
    const failed = await getComplaintPage();
    expect(failed.unavailable).toBe(true);
    expect(failed.items).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[data:getComplaintPage]", expect.any(String));
  });

  it("an empty but working database is NOT 'unavailable'", async () => {
    const { getComplaintPage } = await import("@/app/_lib/data");
    const page = await getComplaintPage();
    expect(page.items).toEqual([]);
    expect(page.unavailable).toBe(false);
  });

  it("pages the public list (total counted before paging)", async () => {
    const { getComplaintPage } = await import("@/app/_lib/data");
    const row = (n: number) => ({
      id: `00000000-0000-4000-8000-00000000000${n}`,
      category: "garbage",
      area_name: "Gulshan",
      town_name: "Gulshan Town",
      photo_url: null,
      status: "published",
      resolved_by: null,
      created_at: `2026-09-0${n}T00:00:00.000Z`,
      is_overdue: false,
      affected_count: 0,
      is_sensitive: false,
      authority: null,
    });
    fake.seed("complaints", [row(1), row(2), row(3)]);
    const first = await getComplaintPage({ limit: 2, page: 1 });
    const second = await getComplaintPage({ limit: 2, page: 2 });
    expect(first).toMatchObject({ total: 3, totalPages: 2, unavailable: false });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).toBe(row(1).id); // newest first, so the oldest is on page 2
  });

  it("getComplaintList keeps returning a plain empty array on failure", async () => {
    fake.failNext("complaints", "select");
    expect(await getComplaintList()).toEqual([]);
  });
});

describe("other public pages also tell 'database down' apart from 'no data'", () => {
  it("rankings: a failed query is flagged unavailable and logged", async () => {
    const { getRankingsResult } = await import("@/app/_lib/data");
    fake.failNext("authorities", "select"); // getAuthorityRankings reads the authorities table first
    const result = await getRankingsResult("all");
    expect(result.unavailable).toBe(true);
    expect(result.data).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[data:getRankings]", expect.any(String));
  });

  it("authorities: a failed query is flagged unavailable and logged", async () => {
    const { getAuthoritiesResult } = await import("@/app/_lib/data");
    fake.failNext("authorities", "select");
    const result = await getAuthoritiesResult();
    expect(result.unavailable).toBe(true);
    expect(result.data).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[data:getAuthorities]", expect.any(String));
  });

  it("authorities: an empty but working table is NOT unavailable", async () => {
    const { getAuthoritiesResult } = await import("@/app/_lib/data");
    expect(await getAuthoritiesResult()).toEqual({ data: [], unavailable: false });
  });

  it("authority by slug: a database failure is not the same as an unknown slug", async () => {
    const { getAuthorityBySlugResult } = await import("@/app/_lib/data");
    expect(await getAuthorityBySlugResult("nope")).toEqual({ data: null, unavailable: false });
    fake.failNext("authorities", "select");
    const failed = await getAuthorityBySlugResult("nope");
    expect(failed.data).toBeNull();
    expect(failed.unavailable).toBe(true);
  });

  it("success stories: a failed query is flagged unavailable and logged", async () => {
    const { getSuccessStoriesResult } = await import("@/app/_lib/data");
    fake.failNext("complaints", "select");
    const result = await getSuccessStoriesResult();
    expect(result.unavailable).toBe(true);
    expect(result.data).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[data:getSuccessStories]", expect.any(String));
  });

  it("map: a failed query is flagged unavailable and logged", async () => {
    const { getMapPointsResult } = await import("@/app/_lib/data");
    fake.failNext("complaints", "select");
    const result = await getMapPointsResult();
    expect(result.unavailable).toBe(true);
    expect(result.data).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[data:getMapPoints]", expect.any(String));
  });

  it("the old array functions still return a plain empty array on failure", async () => {
    const { getAuthorities, getMapPoints } = await import("@/app/_lib/data");
    fake.failNext("authorities", "select");
    expect(await getAuthorities()).toEqual([]);
    fake.failNext("complaints", "select");
    expect(await getMapPoints()).toEqual([]);
  });
});

describe("timeout policy: one safe retry for connection problems only", () => {
  const TIMEOUT_MESSAGE = "timed out after 4000ms";

  it("a timeout on the 1st attempt is retried and the 2nd attempt succeeds (no error, not unavailable)", async () => {
    const { getAuthoritiesResult } = await import("@/app/_lib/data");
    fake.seed("authorities", [
      { id: "a1", slug: "ksmc", name_en: "KMC", name_ur: "KMC", short_name: "KMC", categories: ["garbage"] },
    ]);
    fake.failNext("authorities", "select", TIMEOUT_MESSAGE); // only the first attempt fails
    const result = await getAuthoritiesResult();
    expect(result.unavailable).toBe(false);
    expect(result.data).toHaveLength(1);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("a network error (fetch failed) is also retried", async () => {
    const { getHomeStats } = await import("@/app/_lib/data");
    fake.failNext("complaints", "select", "TypeError: fetch failed");
    expect(await getHomeStats()).toEqual({ reported: 0, resolved: 0, unavailable: false });
  });

  it("a permission / validation error is NOT retried: the single failure ends in unavailable and console.error", async () => {
    const { getAuthoritiesResult } = await import("@/app/_lib/data");
    // If it were retried, the 2nd attempt would succeed (only 1 failure queued) and unavailable would be false.
    fake.failNext("authorities", "select", "permission denied for table authorities");
    const result = await getAuthoritiesResult();
    expect(result).toEqual({ data: [], unavailable: true });
    expect(errorSpy).toHaveBeenCalledWith("[data:getAuthorities]", "permission denied for table authorities");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("after the final failure the fallback comes back with unavailable true and a warn that mentions the paused project", async () => {
    const { getAuthoritiesResult } = await import("@/app/_lib/data");
    fake.failNext("authorities", "select", TIMEOUT_MESSAGE, 2); // both attempts fail
    const result = await getAuthoritiesResult();
    expect(result).toEqual({ data: [], unavailable: true });
    expect(errorSpy).not.toHaveBeenCalled(); // a timeout must not open the red dev overlay
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toBe("[data:getAuthorities]");
    expect(String(warnSpy.mock.calls[0][1])).toMatch(/paused/i);
  });

  it("a database that never answers: 2 attempts, gives up with unavailable true, total wait stays under 10 seconds", async () => {
    vi.useFakeTimers();
    const { getAuthoritiesResult, QUERY_TIMEOUT_MS, RETRY_PAUSE_MS } = await import("@/app/_lib/data");
    let calls = 0;
    state.fake = {
      from: () => ({
        select: () => ({
          order: () => {
            calls += 1;
            return new Promise(() => {}); // never resolves
          },
        }),
      }),
    };
    const pending = getAuthoritiesResult();
    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS + RETRY_PAUSE_MS + QUERY_TIMEOUT_MS);
    const result = await pending;
    expect(calls).toBe(2);
    expect(result).toEqual({ data: [], unavailable: true });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(QUERY_TIMEOUT_MS * 2 + RETRY_PAUSE_MS).toBeLessThan(10_000);
  });

  it("the real HTTP abort in server.ts is never shorter than the page-data timeout", () => {
    const source = readFileSync("src/lib/supabase/server.ts", "utf8");
    const match = source.match(/const QUERY_TIMEOUT_MS = (\d+);/);
    expect(match).not.toBeNull();
    return import("@/app/_lib/data").then(({ QUERY_TIMEOUT_MS }) => {
      expect(Number(match![1])).toBeGreaterThanOrEqual(QUERY_TIMEOUT_MS);
    });
  });
});
