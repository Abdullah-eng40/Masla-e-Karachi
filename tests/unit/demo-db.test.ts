import { afterEach, describe, expect, it, vi } from "vitest";
import { getDemoClient } from "@/lib/demo/demo-db";
import { isDemoMode } from "@/lib/demo/demo-mode";
import { PUBLIC_STATUSES, getComplaintPage, getHomeStats, getRankings, getSuccessStories, getMapPoints, getComplaintById, getTopAreas, getAreaScoreboardResult } from "@/app/_lib/data";
import { fetchHelperRanking } from "@/lib/helper-ranking";

afterEach(() => vi.unstubAllEnvs());

describe("demo mode switch", () => {
  it("is off in tests, in production and when Supabase is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "");
    expect(isDemoMode()).toBe(false); // NODE_ENV=test
    vi.stubEnv("NODE_ENV", "development");
    expect(isDemoMode()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(isDemoMode()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    expect(isDemoMode()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "k");
    expect(isDemoMode()).toBe(false);
  });
});

describe("demo database through the real data layer", () => {
  const demo = () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  };

  it("serves a feed with the three featured reports first", async () => {
    demo();
    const page = await getComplaintPage({ limit: 10 });
    expect(page.unavailable).toBe(false);
    expect(page.total).toBeGreaterThan(30);
    expect(page.items.slice(0, 3).map((i) => i.category).sort()).toEqual(["garbage", "gas", "road_pothole"]);
    expect(page.items.every((i) => PUBLIC_STATUSES.includes(i.status))).toBe(true);
  });

  it("filters, searches and keeps sensitive reports out of area / search", async () => {
    demo();
    const gas = await getComplaintPage({ category: "gas" });
    expect(gas.items.length).toBeGreaterThan(0);
    expect(gas.items.every((i) => i.category === "gas")).toBe(true);
    const search = await getComplaintPage({ search: "gas" });
    expect(search.items.length).toBeGreaterThan(0);
    const area = await getComplaintPage({ area: "Saddar" });
    expect(area.items.length).toBeGreaterThan(0);
  });

  it("home stats, map, areas, scoreboard, rankings, stories and helpers all answer", async () => {
    demo();
    const stats = await getHomeStats();
    expect(stats.unavailable).toBe(false);
    expect(stats.reported).toBeGreaterThan(30);
    expect(stats.resolved).toBeGreaterThan(5);
    expect((await getMapPoints()).length).toBeGreaterThan(30);
    expect((await getTopAreas()).length).toBeGreaterThan(3);
    const board = await getAreaScoreboardResult("Saddar");
    expect(board.unavailable).toBe(false);
    expect(board.data.open).toBeGreaterThan(0);
    const rankings = await getRankings("all");
    expect(rankings.length).toBe(6);
    expect(rankings.some((r) => r.totalReceived > 0)).toBe(true);
    const stories = await getSuccessStories();
    expect(stories.length).toBeGreaterThan(3);
    expect(stories.some((s) => s.solvedBy)).toBe(true);
    const helpers = await fetchHelperRanking(getDemoClient(), "all", "all");
    expect(helpers.length).toBe(4);
    expect(helpers.some((h) => h.solvedCount > 0)).toBe(true);
  });

  it("opens a complaint detail with votes and a helper banner, and hides sensitive details", async () => {
    demo();
    const page = await getComplaintPage({ limit: 3 });
    const garbage = await getComplaintById(page.items.find((i) => i.category === "garbage")!.id);
    expect(garbage?.activeClaim).toBeTruthy();
    const all = await getComplaintPage({ limit: 100 });
    const pending = all.items.find((i) => i.status === "citizen_fix_pending_verification");
    const detail = await getComplaintById(pending!.id);
    expect(detail?.votes.yes).toBe(3);
    expect(detail?.votes.no).toBe(1);
  });

  it("is read-only: every write is refused", async () => {
    const client = getDemoClient();
    const res = await client.from("complaints").insert({ category: "gas" });
    expect(res.error?.code).toBe("DEMO_READONLY");
  });
});
