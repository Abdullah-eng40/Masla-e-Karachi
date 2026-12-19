import { describe, expect, it } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { buildAuthorityRanking, computeScore, getAuthorityRankings, type AuthorityStatsRow } from "@/lib/ranking";

const authority = { id: "a1", short_name: "KMC", name_en: "Karachi Metropolitan Corporation", name_ur: "کے ایم سی" };

describe("computeScore", () => {
  it("matches the worked example written in src/lib/ranking.ts (75% resolved, 2 days, 1 overdue = 68)", () => {
    expect(computeScore({ resolvedPercent: 75, avgResolutionDays: 2, overdueCount: 1, reopenedCount: 0 })).toBe(68);
  });

  it("scores a perfect authority as 100", () => {
    expect(computeScore({ resolvedPercent: 100, avgResolutionDays: 0, overdueCount: 0, reopenedCount: 0 })).toBe(100);
  });

  it("10 days average and 1 overdue, everything resolved: 100 - 2x10 - 3x1 = 77", () => {
    // NOTE: the fix plan text says "= 79" for this case, but the documented formula
    // (2 per day, 3 per overdue) gives 77. The formula in ranking.ts is the source of truth.
    expect(computeScore({ resolvedPercent: 100, avgResolutionDays: 10, overdueCount: 1, reopenedCount: 0 })).toBe(77);
  });

  it("subtracts 5 per reopened problem", () => {
    expect(computeScore({ resolvedPercent: 50, avgResolutionDays: 1, overdueCount: 0, reopenedCount: 2 })).toBe(38);
  });

  it("treats a missing average as 0 days", () => {
    expect(computeScore({ resolvedPercent: 0, avgResolutionDays: null, overdueCount: 0, reopenedCount: 0 })).toBe(0);
  });

  it("can go below zero and rounds to one decimal", () => {
    expect(computeScore({ resolvedPercent: 0, avgResolutionDays: 3.33, overdueCount: 4, reopenedCount: 1 })).toBe(-23.7);
  });
});

describe("buildAuthorityRanking", () => {
  it("turns the SQL numbers (strings included) into the public shape", () => {
    const stats: AuthorityStatsRow = {
      authority_id: "a1",
      total_received: "4",
      total_resolved: "3",
      avg_resolution_days: "2.04",
      pending_count: "1",
      overdue_count: "1",
      reopened_count: "0",
    };
    const ranking = buildAuthorityRanking(authority, stats);
    expect(ranking).toMatchObject({
      authorityId: "a1",
      shortName: "KMC",
      totalReceived: 4,
      totalResolved: 3,
      resolvedPercent: 75,
      avgResolutionDays: 2,
      pendingCount: 1,
      overdueCount: 1,
      reopenedCount: 0,
    });
    expect(ranking.score).toBe(68);
  });

  it("gives an authority with no complaints a clean zero row", () => {
    const ranking = buildAuthorityRanking(authority, undefined);
    expect(ranking).toMatchObject({ totalReceived: 0, totalResolved: 0, resolvedPercent: 0, avgResolutionDays: null, score: 0 });
  });

  it("does not crash on junk numbers", () => {
    const ranking = buildAuthorityRanking(authority, {
      authority_id: "a1",
      total_received: "abc",
      total_resolved: null as unknown as number,
      avg_resolution_days: "n/a",
      pending_count: 0,
      overdue_count: 0,
      reopened_count: 0,
    });
    expect(ranking.totalReceived).toBe(0);
    expect(ranking.avgResolutionDays).toBeNull();
  });
});

describe("getAuthorityRankings", () => {
  function setup() {
    const fake = new FakeSupabase();
    fake.seed("authorities", [
      { id: "a1", short_name: "KMC", name_en: "KMC", name_ur: "کے ایم سی" },
      { id: "a2", short_name: "KWSC", name_en: "KWSC", name_ur: "کے ڈبلیو ایس سی" },
      { id: "a3", short_name: "K-Electric", name_en: "K-Electric", name_ur: "کے الیکٹرک" },
    ]);
    fake.rpcResults["authority_ranking_stats"] = [
      { authority_id: "a1", total_received: 4, total_resolved: 3, avg_resolution_days: 2, pending_count: 1, overdue_count: 1, reopened_count: 0 },
      { authority_id: "a2", total_received: 10, total_resolved: 2, avg_resolution_days: 12, pending_count: 8, overdue_count: 5, reopened_count: 1 },
    ];
    return fake;
  }

  it("sorts best score first and keeps authorities that have no data", async () => {
    const list = await getAuthorityRankings(setup().asClient(), "all");
    expect(list.map((r) => r.shortName)).toEqual(["KMC", "K-Electric", "KWSC"]);
    // KWSC: 20% resolved - 2x12 days - 3x5 overdue - 5x1 reopened = -24
    expect(list.map((r) => r.score)).toEqual([68, 0, -24]);
  });

  it("asks for no date limit on 'all' and about 7 days back on 'week'", async () => {
    const fake = setup();
    await getAuthorityRankings(fake.asClient(), "all");
    expect(fake.rpcCalls[0].args).toEqual({ p_since: null });

    await getAuthorityRankings(fake.asClient(), "week");
    const since = new Date((fake.rpcCalls[1].args as { p_since: string }).p_since).getTime();
    const days = (Date.now() - since) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
  });

  it("returns an empty list when there are no authorities", async () => {
    expect(await getAuthorityRankings(new FakeSupabase().asClient())).toEqual([]);
  });
});
