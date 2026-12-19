import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import {
  HELPER_REJECTED_PENALTY,
  buildHelperRanking,
  compareHelperRankings,
  computeHelperScore,
  fetchHelperRanking,
} from "@/lib/helper-ranking";
import {
  DEFAULT_HELPER_CLAIM_DAYS,
  DEFAULT_HELPER_MAX_ACTIVE_CLAIMS,
  claimExpiryDate,
  helperClaimDays,
  helperMaxActiveClaims,
} from "@/lib/helper-claims";
import { hashHelperToken, helperTypeAllowed } from "@/lib/helper-token";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("computeHelperScore", () => {
  it("is solved - 5 x rejected", () => {
    expect(HELPER_REJECTED_PENALTY).toBe(5);
    expect(computeHelperScore({ solvedCount: 7, rejectedCount: 1 })).toBe(2);
    expect(computeHelperScore({ solvedCount: 3, rejectedCount: 0 })).toBe(3);
    expect(computeHelperScore({ solvedCount: 0, rejectedCount: 0 })).toBe(0);
  });

  it("can go below zero (a rejected claim costs 5 solved fixes)", () => {
    expect(computeHelperScore({ solvedCount: 1, rejectedCount: 2 })).toBe(-9);
  });
});

describe("compareHelperRankings (tie-break)", () => {
  const row = (slug: string, solvedCount: number, rejectedCount: number) =>
    buildHelperRanking(
      { id: slug, slug, name_en: slug, name_ur: slug, helper_type: "ngo" },
      { helper_id: slug, solved_count: solvedCount, rejected_count: rejectedCount, active_count: 0 }
    );

  it("orders by score, then more solved, then slug A to Z", () => {
    const list = [
      row("zeta", 5, 0), // score 5
      row("alpha", 6, 1), // score 1
      row("beta", 5, 0), // score 5, same solved as zeta -> slug decides
      row("gamma", 10, 1), // score 5, more solved -> before beta and zeta
    ].sort(compareHelperRankings);
    expect(list.map((r) => r.slug)).toEqual(["gamma", "beta", "zeta", "alpha"]);
  });
});

describe("fetchHelperRanking", () => {
  let fake: FakeSupabase;
  const NOW = "2026-10-12T00:00:00.000Z";

  beforeEach(() => {
    fake = new FakeSupabase();
    fake.seed("helper_profiles", [
      { id: "h1", slug: "b-ngo", name_en: "B NGO", name_ur: "ب", helper_type: "ngo", is_verified: true, is_active: true },
      { id: "h2", slug: "a-person", name_en: "A Person", name_ur: "ا", helper_type: "individual", is_verified: true, is_active: true },
      { id: "h3", slug: "unverified", name_en: "U", name_ur: "ی", helper_type: "ngo", is_verified: false, is_active: true },
      { id: "h4", slug: "inactive", name_en: "I", name_ur: "ی", helper_type: "ngo", is_verified: true, is_active: false },
    ]);
    fake.seed("complaints", [
      { id: "c1", is_sensitive: false, is_duplicate_of: null },
      { id: "c2", is_sensitive: false, is_duplicate_of: null },
      { id: "c3", is_sensitive: false, is_duplicate_of: null },
      { id: "c4", is_sensitive: true, is_duplicate_of: null },
    ]);
    fake.seed("helper_claims", [
      { id: "k1", complaint_id: "c1", helper_id: "h1", status: "completed", closed_at: NOW },
      { id: "k2", complaint_id: "c2", helper_id: "h1", status: "completed", closed_at: "2025-01-01T00:00:00.000Z" },
      { id: "k3", complaint_id: "c3", helper_id: "h2", status: "completed", closed_at: NOW },
      { id: "k4", complaint_id: "c4", helper_id: "h2", status: "completed", closed_at: NOW }, // sensitive: never counts
    ]);
  });

  it("returns verified, active helpers with the score from the formula, best first", async () => {
    const ranking = await fetchHelperRanking(fake.asClient(), "all", "all");
    expect(ranking.map((r) => [r.slug, r.solvedCount, r.score])).toEqual([
      ["b-ngo", 2, 2],
      ["a-person", 1, 1],
    ]);
    expect(fake.rpcCalls[0]).toEqual({ name: "helper_ranking_stats", args: { p_since: null } });
  });

  it("asks only for the period start (the formula stays in TypeScript)", async () => {
    await fetchHelperRanking(fake.asClient(), "week", "all");
    const since = (fake.rpcCalls[0].args as { p_since: string }).p_since;
    const ageMs = Date.now() - new Date(since).getTime();
    expect(Math.abs(ageMs - 7 * 24 * 60 * 60 * 1000)).toBeLessThan(5000);
  });

  it("filters by type", async () => {
    const ngos = await fetchHelperRanking(fake.asClient(), "all", "ngo");
    expect(ngos.map((r) => r.slug)).toEqual(["b-ngo"]);
    const people = await fetchHelperRanking(fake.asClient(), "all", "individual");
    expect(people.map((r) => r.slug)).toEqual(["a-person"]);
    expect(await fetchHelperRanking(fake.asClient(), "all", "party")).toEqual([]);
  });

  it("lists a helper with no activity yet at score 0, and ignores stats rows of helpers who are not listed", async () => {
    fake.rpcResults["helper_ranking_stats"] = [
      { helper_id: "h3", solved_count: 99, rejected_count: 0, active_count: 0 },
    ];
    const ranking = await fetchHelperRanking(fake.asClient());
    expect(ranking.map((r) => [r.slug, r.score])).toEqual([
      ["a-person", 0],
      ["b-ngo", 0],
    ]);
  });

  it("accepts counts that come back as text (bigint)", async () => {
    fake.rpcResults["helper_ranking_stats"] = [
      { helper_id: "h1", solved_count: "4", rejected_count: "1", active_count: "2" },
    ];
    const first = (await fetchHelperRanking(fake.asClient())).find((r) => r.slug === "b-ngo");
    expect(first).toMatchObject({ slug: "b-ngo", solvedCount: 4, rejectedCount: 1, activeCount: 2, score: -1 });
  });

  it("returns an empty list when nobody is listed, without asking for stats", async () => {
    const empty = new FakeSupabase();
    expect(await fetchHelperRanking(empty.asClient())).toEqual([]);
    expect(empty.rpcCalls).toHaveLength(0);
  });

  it("throws when the database cannot be read", async () => {
    fake.failNext("helper_profiles", "select", "db down");
    await expect(fetchHelperRanking(fake.asClient())).rejects.toMatchObject({ message: "db down" });
  });
});

describe("helper claim settings", () => {
  it("uses 14 days and 5 active claims when nothing is set", () => {
    vi.stubEnv("HELPER_CLAIM_DAYS", "");
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "");
    expect(DEFAULT_HELPER_CLAIM_DAYS).toBe(14);
    expect(DEFAULT_HELPER_MAX_ACTIVE_CLAIMS).toBe(5);
    expect(helperClaimDays()).toBe(14);
    expect(helperMaxActiveClaims()).toBe(5);
  });

  it("takes HELPER_CLAIM_DAYS from the environment, minimum 3 days", () => {
    vi.stubEnv("HELPER_CLAIM_DAYS", "30");
    expect(helperClaimDays()).toBe(30);
    vi.stubEnv("HELPER_CLAIM_DAYS", "3");
    expect(helperClaimDays()).toBe(3);
    // below the minimum, not a whole number, or nonsense: the default is used
    for (const bad of ["2", "1", "0", "-5", "7.5", "ten", "5 days", "1e3"]) {
      vi.stubEnv("HELPER_CLAIM_DAYS", bad);
      expect(helperClaimDays()).toBe(14);
    }
  });

  it("takes HELPER_MAX_ACTIVE_CLAIMS from the environment, minimum 1", () => {
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "8");
    expect(helperMaxActiveClaims()).toBe(8);
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "1");
    expect(helperMaxActiveClaims()).toBe(1);
    for (const bad of ["0", "-1", "2.5", "many"]) {
      vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", bad);
      expect(helperMaxActiveClaims()).toBe(5);
    }
  });

  it("claimExpiryDate adds the claim days", () => {
    vi.stubEnv("HELPER_CLAIM_DAYS", "");
    const from = new Date("2026-10-12T10:00:00.000Z");
    expect(claimExpiryDate(from).toISOString()).toBe("2026-10-26T10:00:00.000Z");
    expect(claimExpiryDate(from, 3).toISOString()).toBe("2026-10-15T10:00:00.000Z");
    vi.stubEnv("HELPER_CLAIM_DAYS", "7");
    expect(claimExpiryDate(from).toISOString()).toBe("2026-10-19T10:00:00.000Z");
    // the start date is not changed
    expect(from.toISOString()).toBe("2026-10-12T10:00:00.000Z");
  });
});

describe("scripts/create-helper.mjs", () => {
  it("makes mek_help_ + 32 random bytes and hashes exactly like the server", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    const token = script.generateToken();
    expect(token).toMatch(/^mek_help_[0-9a-f]{64}$/);
    expect(script.generateToken()).not.toBe(token);
    expect(script.hashToken(token)).toBe(hashHelperToken(token));
  });

  it("makes a safe slug from the English name", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    expect(script.makeSlug("Green Karachi Trust")).toBe("green-karachi-trust");
    expect(script.makeSlug("  Edhi & Sons (Clifton)! ")).toBe("edhi-sons-clifton");
    expect(script.makeSlug("Café Ámbar")).toBe("cafe-ambar");
    expect(() => script.makeSlug("گرین")).toThrow();
    expect(() => script.makeSlug("---")).toThrow();
  });

  it("prints SQL with the hash only, never the token, and creates the helper verified", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    const token = script.generateToken();
    const hash = script.hashToken(token);
    const sql = script.buildInsertSql({
      type: "ngo",
      nameEn: "Green Karachi Trust",
      nameUr: "گرین کراچی ٹرسٹ",
      slug: "green-karachi-trust",
      label: "green-karachi-trust",
      tokenHash: hash,
    });
    expect(sql).toContain(hash);
    expect(sql).not.toContain(token);
    expect(sql).toContain("insert into public.helper_profiles");
    expect(sql).toContain("insert into public.helper_credentials");
    expect(sql).toContain("'green-karachi-trust', 'Green Karachi Trust', 'گرین کراچی ٹرسٹ', 'ngo', true, true");
    expect(sql).toContain(
      "update public.helper_credentials set is_active = false, revoked_at = now() where label = 'green-karachi-trust';"
    );
  });

  it("rejects bad type, party without HELPER_ALLOW_PARTY, and unsafe input", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    const base = { nameEn: "Ok Name", nameUr: "ٹھیک", slug: "ok-name", label: "ok-name", tokenHash: "0".repeat(64) };
    expect(() => script.buildInsertSql({ ...base, type: "company" })).toThrow(/type must be/);
    expect(() => script.buildInsertSql({ ...base, type: "party" }, {})).toThrow(/not allowed/);
    expect(() => script.buildInsertSql({ ...base, type: "party" }, { HELPER_ALLOW_PARTY: "false" })).toThrow(/not allowed/);
    expect(script.buildInsertSql({ ...base, type: "party" }, { HELPER_ALLOW_PARTY: "true" })).toContain("'party'");
    expect(() => script.buildInsertSql({ ...base, type: "ngo", nameEn: "x'; drop table x;--" })).toThrow();
    expect(() => script.buildInsertSql({ ...base, type: "ngo", nameUr: "a;b" })).toThrow();
    expect(() => script.buildInsertSql({ ...base, type: "ngo", slug: "Bad Slug" })).toThrow();
    expect(() => script.buildInsertSql({ ...base, type: "ngo", tokenHash: "not-a-hash" })).toThrow();
  });

  it("doubles an apostrophe inside a name so the SQL stays valid", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    const sql = script.buildInsertSql({
      type: "individual",
      nameEn: "Ali's Team",
      nameUr: "علی",
      slug: "alis-team",
      label: "alis-team",
      tokenHash: "a".repeat(64),
    });
    expect(sql).toContain("'Ali''s Team'");
  });

  it("agrees with the server about which types are allowed", async () => {
    const script = await import("../../scripts/create-helper.mjs");
    for (const value of ["individual", "ngo", "party", "company"]) {
      for (const allow of ["", "false", "true"]) {
        vi.stubEnv("HELPER_ALLOW_PARTY", allow);
        expect(script.typeAllowed(value, { HELPER_ALLOW_PARTY: allow })).toBe(helperTypeAllowed(value));
      }
    }
  });
});
