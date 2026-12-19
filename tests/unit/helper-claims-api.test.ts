import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown, notConfigured: false }));
vi.mock("@/lib/supabase/server", async () => {
  const { SupabaseNotConfiguredError: NotConfigured } = await import("@/lib/supabase/errors");
  return {
    getSupabaseAdmin: () => {
      if (state.notConfigured) throw new NotConfigured();
      return state.fake;
    },
    MEDIA_BUCKET: "complaint-media",
    PRIVATE_MEDIA_BUCKET: "complaint-media-private",
  };
});

import { POST as claim } from "@/app/api/helper/claims/route";
import { POST as withdraw } from "@/app/api/helper/claims/[id]/withdraw/route";
import { GET as ranking } from "@/app/api/helpers/ranking/route";
import { GET as profile } from "@/app/api/helpers/[slug]/route";
import { hashHelperToken } from "@/lib/helper-token";
import { getClientIp, hashIp } from "@/lib/tracking-code";

const H1 = "11111111-0000-4000-8000-000000000001";
const H2 = "11111111-0000-4000-8000-000000000002";
const H_UNVERIFIED = "11111111-0000-4000-8000-000000000003";
const H_INACTIVE = "11111111-0000-4000-8000-000000000004";
const TOKEN1 = "mek_help_token_one_for_tests";
const TOKEN2 = "mek_help_token_two_for_tests";
const HASH1 = hashHelperToken(TOKEN1);

const C_OPEN = "cccccccc-0000-4000-8000-000000000001";
const C_SENSITIVE = "cccccccc-0000-4000-8000-000000000002";
const C_WAITING = "cccccccc-0000-4000-8000-000000000003";
const C_PENDING = "cccccccc-0000-4000-8000-000000000004";
const C_DUP = "cccccccc-0000-4000-8000-000000000005";
const C_OTHER = "cccccccc-0000-4000-8000-000000000006";
const C_THIRD = "cccccccc-0000-4000-8000-000000000007";
const MISSING = "cccccccc-0000-4000-8000-0000000000ff";

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

const baseComplaint = { category: "garbage", description: "d", area_name: "a", town_name: "t", is_sensitive: false, is_duplicate_of: null };

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  state.notConfigured = false;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.seed("helper_profiles", [
    { id: H1, slug: "green-karachi", name_en: "Green Karachi", name_ur: "گرین کراچی", helper_type: "ngo", is_verified: true, is_active: true },
    { id: H2, slug: "ali-khan", name_en: "Ali Khan", name_ur: "علی خان", helper_type: "individual", is_verified: true, is_active: true },
    { id: H_UNVERIFIED, slug: "not-yet", name_en: "Not Yet", name_ur: "ابھی نہیں", helper_type: "individual", is_verified: false, is_active: true },
    { id: H_INACTIVE, slug: "switched-off", name_en: "Switched Off", name_ur: "بند", helper_type: "ngo", is_verified: true, is_active: false },
  ]);
  fake.seed("helper_credentials", [
    { id: "k1", helper_id: H1, label: "green-karachi", token_hash: HASH1, is_active: true },
    { id: "k2", helper_id: H2, label: "ali-khan", token_hash: hashHelperToken(TOKEN2), is_active: true },
  ]);
  fake.seed("complaints", [
    { id: C_OPEN, status: "published", ...baseComplaint },
    { id: C_SENSITIVE, status: "published", ...baseComplaint, is_sensitive: true },
    { id: C_WAITING, status: "citizen_fix_pending_verification", ...baseComplaint },
    { id: C_PENDING, status: "pending_review", ...baseComplaint },
    { id: C_DUP, status: "published", ...baseComplaint, is_duplicate_of: C_OPEN },
    { id: C_OTHER, status: "in_progress", ...baseComplaint },
    { id: C_THIRD, status: "reopened", ...baseComplaint },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const claimReq = (token: string | null, body: unknown = { complaintId: C_OPEN }, ip = freshIp()) =>
  claim(
    new NextRequest("http://localhost/api/helper/claims", {
      method: "POST",
      headers: { "x-forwarded-for": ip, ...(token ? { "x-helper-token": token } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );

const withdrawReq = (token: string | null, id: string, ip = freshIp()) =>
  withdraw(
    new NextRequest(`http://localhost/api/helper/claims/${id}/withdraw`, {
      method: "POST",
      headers: { "x-forwarded-for": ip, ...(token ? { "x-helper-token": token } : {}) },
    }),
    { params: Promise.resolve({ id }) }
  );

const rankingReq = (query = "") => ranking(new NextRequest(`http://localhost/api/helpers/ranking${query}`));
const profileReq = (slug: string) =>
  profile(new NextRequest(`http://localhost/api/helpers/${slug}`), { params: Promise.resolve({ slug }) });

const activeClaims = () => fake.rows("helper_claims").filter((c) => c.status === "active");

describe("POST /api/helper/claims", () => {
  it("401 without a token and with a wrong token", async () => {
    expect((await claimReq(null)).status).toBe(401);
    expect((await claimReq("mek_help_wrong")).status).toBe(401);
    expect(fake.rows("helper_claims")).toHaveLength(0);
  });

  it("401 for a revoked token, an unverified helper and a switched-off helper", async () => {
    fake.seed("helper_credentials", [
      { id: "k3", helper_id: H1, label: "old", token_hash: hashHelperToken("revoked"), is_active: false },
      { id: "k4", helper_id: H_UNVERIFIED, label: "nv", token_hash: hashHelperToken("unverified"), is_active: true },
      { id: "k5", helper_id: H_INACTIVE, label: "off", token_hash: hashHelperToken("off"), is_active: true },
    ]);
    for (const token of ["revoked", "unverified", "off"]) expect((await claimReq(token)).status).toBe(401);
  });

  it("checks the rate limit BEFORE the token", async () => {
    const ip = "203.0.113.99";
    const key = `helper-claim:${hashIp(getClientIp(new Headers({ "x-forwarded-for": ip })))}`;
    fake.seed("rate_limit_hits", Array.from({ length: 60 }, () => ({ bucket_key: key, created_at: new Date().toISOString() })));
    // a GOOD token is still refused, and it was never even looked at
    const res = await claimReq(TOKEN1, { complaintId: C_OPEN }, ip);
    expect(res.status).toBe(429);
    expect(fake.rows("helper_credentials")[0].last_used_at).toBeUndefined();
    expect(fake.rows("helper_claims")).toHaveLength(0);
  });

  it("503 (fail closed) when the rate limiter itself is broken", async () => {
    fake.failNext("rate_limit_hits", "insert", "table gone");
    expect((await claimReq(TOKEN1)).status).toBe(503);
  });

  it("500, not 401, when the database cannot be read", async () => {
    fake.failNext("helper_credentials", "select", "db down");
    const res = await claimReq(TOKEN1);
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe("SERVER_ERROR");
  });

  it("400 for a body that is not JSON or has no valid complaintId", async () => {
    expect((await claimReq(TOKEN1, "not json")).status).toBe(400);
    expect((await claimReq(TOKEN1, {})).status).toBe(400);
    expect((await claimReq(TOKEN1, { complaintId: "123" })).status).toBe(400);
  });

  it("404 for a complaint that does not exist or is not public", async () => {
    expect((await claimReq(TOKEN1, { complaintId: MISSING })).status).toBe(404);
    expect((await claimReq(TOKEN1, { complaintId: C_PENDING })).status).toBe(404);
  });

  it("403 for a sensitive complaint, and nothing is saved", async () => {
    const res = await claimReq(TOKEN1, { complaintId: C_SENSITIVE });
    expect(res.status).toBe(403);
    expect(fake.rows("helper_claims")).toHaveLength(0);
  });

  it("409 when the complaint is waiting for a vote, is resolved, or is a merged duplicate", async () => {
    expect((await claimReq(TOKEN1, { complaintId: C_WAITING })).status).toBe(409);
    expect((await claimReq(TOKEN1, { complaintId: C_DUP })).status).toBe(409);
    fake.seed("complaints", [
      { id: "cccccccc-0000-4000-8000-0000000000a1", status: "resolved_department", ...baseComplaint },
      { id: "cccccccc-0000-4000-8000-0000000000a2", status: "resolved_community", ...baseComplaint },
    ]);
    expect((await claimReq(TOKEN1, { complaintId: "cccccccc-0000-4000-8000-0000000000a1" })).status).toBe(409);
    expect((await claimReq(TOKEN1, { complaintId: "cccccccc-0000-4000-8000-0000000000a2" })).status).toBe(409);
    expect(fake.rows("helper_claims")).toHaveLength(0);
  });

  it("creates the claim for 14 days and does NOT change the complaint status", async () => {
    const before = Date.now();
    const res = await claimReq(TOKEN1);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    const days = (new Date(json.expiresAt).getTime() - before) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThan(14.01);
    expect(JSON.stringify(json)).not.toContain(TOKEN1);

    expect(activeClaims()).toHaveLength(1);
    expect(activeClaims()[0]).toMatchObject({ complaint_id: C_OPEN, helper_id: H1, status: "active" });
    expect(fake.rows("complaints").find((c) => c.id === C_OPEN)?.status).toBe("published");
    expect(fake.rows("status_updates")).toHaveLength(0);
  });

  it("accepts in_progress and reopened complaints too", async () => {
    expect((await claimReq(TOKEN1, { complaintId: C_OTHER })).status).toBe(200);
    expect((await claimReq(TOKEN1, { complaintId: C_THIRD })).status).toBe(200);
  });

  it("409 when another helper already has an active claim, and when the same helper claims twice", async () => {
    expect((await claimReq(TOKEN1)).status).toBe(200);
    const other = await claimReq(TOKEN2);
    expect(other.status).toBe(409);
    expect((await other.json()).code).toBe("ALREADY_CLAIMED");
    expect((await claimReq(TOKEN1)).status).toBe(409);
    expect(activeClaims()).toHaveLength(1);
  });

  it("429 when the helper already has the maximum number of active claims", async () => {
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "2");
    expect((await claimReq(TOKEN1, { complaintId: C_OPEN })).status).toBe(200);
    expect((await claimReq(TOKEN1, { complaintId: C_OTHER })).status).toBe(200);
    const res = await claimReq(TOKEN1, { complaintId: C_THIRD });
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("TOO_MANY_CLAIMS");
    expect(activeClaims()).toHaveLength(2);
    // another helper is not affected
    expect((await claimReq(TOKEN2, { complaintId: C_THIRD })).status).toBe(200);
  });

  it("uses a default of 5 active claims", async () => {
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "");
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    fake.seed("complaints", Array.from({ length: 5 }, (_, i) => ({ id: `dddddddd-0000-4000-8000-00000000000${i}`, status: "published", ...baseComplaint })));
    fake.seed(
      "helper_claims",
      Array.from({ length: 5 }, (_, i) => ({ id: `eeeeeeee-0000-4000-8000-00000000000${i}`, complaint_id: `dddddddd-0000-4000-8000-00000000000${i}`, helper_id: H1, status: "active", expires_at: future }))
    );
    expect((await claimReq(TOKEN1)).status).toBe(429);
  });

  it("an old claim that ran out (not yet closed by the daily job) neither counts nor blocks a new claim", async () => {
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "1");
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    fake.seed("helper_claims", [
      { id: "eeeeeeee-0000-4000-8000-0000000000f1", complaint_id: C_OPEN, helper_id: H2, status: "active", claimed_at: "2026-01-01T00:00:00.000Z", expires_at: past },
      { id: "eeeeeeee-0000-4000-8000-0000000000f2", complaint_id: C_OTHER, helper_id: H1, status: "active", claimed_at: "2026-01-01T00:00:00.000Z", expires_at: past },
    ]);
    expect((await claimReq(TOKEN1, { complaintId: C_OPEN })).status).toBe(200);
    const old = fake.rows("helper_claims").find((c) => c.id === "eeeeeeee-0000-4000-8000-0000000000f1");
    expect(old?.status).toBe("expired");
    expect(activeClaims().filter((c) => c.complaint_id === C_OPEN)).toHaveLength(1);
  });

  it("409 when the database unique index says someone else won the race", async () => {
    // The check passes, then the insert collides (another request got in between).
    const realFrom = fake.from.bind(fake);
    vi.spyOn(fake, "from").mockImplementation((table: string) => {
      const query = realFrom(table);
      if (table !== "helper_claims") return query;
      const realInsert = query.insert.bind(query);
      query.insert = (values) => {
        fake.seed("helper_claims", [
          { id: "eeeeeeee-0000-4000-8000-0000000000e1", complaint_id: C_OPEN, helper_id: H2, status: "active", expires_at: new Date(Date.now() + 86400000).toISOString() },
        ]);
        return realInsert(values);
      };
      return query;
    });
    const res = await claimReq(TOKEN1);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ALREADY_CLAIMED");
  });

  it("500 when saving fails for another reason", async () => {
    fake.failNext("helper_claims", "insert", "disk full");
    expect((await claimReq(TOKEN1)).status).toBe(500);
  });
});

describe("POST /api/helper/claims/[id]/withdraw", () => {
  const CLAIM = "eeeeeeee-0000-4000-8000-000000000001";
  const seedClaim = (status = "active", helper = H1) =>
    fake.seed("helper_claims", [
      { id: CLAIM, complaint_id: C_OPEN, helper_id: helper, status, claimed_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() },
    ]);

  it("lets a helper withdraw their own active claim, and then someone else can claim", async () => {
    seedClaim();
    const res = await withdrawReq(TOKEN1, CLAIM);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    const row = fake.rows("helper_claims")[0];
    expect(row.status).toBe("withdrawn");
    expect(typeof row.closed_at).toBe("string");
    expect((await claimReq(TOKEN2)).status).toBe(200);
  });

  it("401 without a valid token", async () => {
    seedClaim();
    expect((await withdrawReq(null, CLAIM)).status).toBe(401);
    expect((await withdrawReq("mek_help_wrong", CLAIM)).status).toBe(401);
    expect(fake.rows("helper_claims")[0].status).toBe("active");
  });

  it("another helper's claim looks like a claim that does not exist (404) and stays active", async () => {
    seedClaim("active", H1);
    expect((await withdrawReq(TOKEN2, CLAIM)).status).toBe(404);
    expect(fake.rows("helper_claims")[0].status).toBe("active");
  });

  it("404 for an unknown or badly formed claim id", async () => {
    expect((await withdrawReq(TOKEN1, "eeeeeeee-0000-4000-8000-0000000000ff")).status).toBe(404);
    expect((await withdrawReq(TOKEN1, "not-a-uuid")).status).toBe(404);
  });

  it("409 when the claim is not active any more", async () => {
    for (const status of ["completed", "rejected", "expired", "withdrawn", "superseded"]) {
      fake.tables["helper_claims"] = [];
      seedClaim(status);
      expect((await withdrawReq(TOKEN1, CLAIM)).status).toBe(409);
      expect(fake.rows("helper_claims")[0].status).toBe(status);
    }
  });

  it("checks the rate limit before the token, and answers 500 (not 401) on a database error", async () => {
    seedClaim();
    const ip = "203.0.113.98";
    const key = `helper-withdraw:${hashIp(getClientIp(new Headers({ "x-forwarded-for": ip })))}`;
    fake.seed("rate_limit_hits", Array.from({ length: 60 }, () => ({ bucket_key: key, created_at: new Date().toISOString() })));
    expect((await withdrawReq(TOKEN1, CLAIM, ip)).status).toBe(429);

    fake.failNext("helper_credentials", "select", "db down");
    expect((await withdrawReq(TOKEN1, CLAIM)).status).toBe(500);
    expect(fake.rows("helper_claims")[0].status).toBe("active");
  });
});

describe("GET /api/helpers/ranking", () => {
  beforeEach(() => {
    const now = new Date().toISOString();
    fake.seed("complaints", [
      { id: "ffffffff-0000-4000-8000-000000000001", status: "resolved_community", ...baseComplaint },
      { id: "ffffffff-0000-4000-8000-000000000002", status: "resolved_community", ...baseComplaint },
      { id: "ffffffff-0000-4000-8000-000000000003", status: "published", ...baseComplaint },
    ]);
    fake.seed("helper_claims", [
      { id: "a1", complaint_id: "ffffffff-0000-4000-8000-000000000001", helper_id: H1, status: "completed", closed_at: now },
      { id: "a2", complaint_id: "ffffffff-0000-4000-8000-000000000002", helper_id: H2, status: "completed", closed_at: now },
      { id: "a3", complaint_id: "ffffffff-0000-4000-8000-000000000003", helper_id: H2, status: "rejected", closed_at: now },
    ]);
  });

  it("503 when Supabase is not configured", async () => {
    state.notConfigured = true;
    const res = await rankingReq();
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("NOT_CONFIGURED");
  });

  it("returns only public fields, best first, with the score from the formula", async () => {
    const res = await rankingReq();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.period).toBe("all");
    expect(json.type).toBe("all");
    expect(json.helpers).toEqual([
      { slug: "green-karachi", nameEn: "Green Karachi", nameUr: "گرین کراچی", helperType: "ngo", solvedCount: 1, rejectedCount: 0, score: 1 },
      { slug: "ali-khan", nameEn: "Ali Khan", nameUr: "علی خان", helperType: "individual", solvedCount: 1, rejectedCount: 1, score: -4 },
    ]);
    const text = JSON.stringify(json);
    for (const secret of ["token", "hash", "is_verified", H1, HASH1]) expect(text).not.toContain(secret);
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
  });

  it("filters by type, and a bad period or type falls back to all", async () => {
    const ngos = await (await rankingReq("?type=ngo")).json();
    expect(ngos.helpers.map((h: { slug: string }) => h.slug)).toEqual(["green-karachi"]);
    const bad = await (await rankingReq("?period=decade&type=company")).json();
    expect(bad.period).toBe("all");
    expect(bad.type).toBe("all");
    expect(bad.helpers).toHaveLength(2);
  });

  it("passes the period on to the database", async () => {
    await rankingReq("?period=month");
    const call = fake.rpcCalls.find((c) => c.name === "helper_ranking_stats");
    expect((call?.args as { p_since: string | null }).p_since).not.toBeNull();
  });

  it("500 when the database cannot be read", async () => {
    fake.failNext("helper_profiles", "select", "db down");
    expect((await rankingReq()).status).toBe(500);
  });
});

describe("GET /api/helpers/[slug]", () => {
  const solved = (n: number, over: Record<string, unknown> = {}) => ({
    id: `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status: "resolved_community",
    ...baseComplaint,
    description: `fixed ${n}`,
    solved_by_helper_id: H1,
    resolved_at: new Date(Date.UTC(2026, 8, 1, 0, n)).toISOString(),
    ...over,
  });

  it("404 for an unknown slug, a badly formed slug, an unverified helper and a switched-off helper", async () => {
    for (const slug of ["nobody", "Bad Slug", "../etc", "not-yet", "switched-off"]) {
      const res = await profileReq(slug);
      expect(res.status).toBe(404);
    }
  });

  it("503 when Supabase is not configured", async () => {
    state.notConfigured = true;
    expect((await profileReq("green-karachi")).status).toBe(503);
  });

  it("shows the helper and the last 20 confirmed, non-sensitive fixes, newest first", async () => {
    fake.seed("complaints", [
      ...Array.from({ length: 25 }, (_, i) => solved(i + 1)),
      solved(90, { is_sensitive: true }),
      solved(91, { status: "citizen_fix_pending_verification" }),
      solved(92, { solved_by_helper_id: H2 }),
      solved(93, { is_duplicate_of: C_OPEN }),
      solved(94, { solved_by_helper_id: null }),
    ]);
    const res = await profileReq("green-karachi");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.helper).toEqual({ slug: "green-karachi", nameEn: "Green Karachi", nameUr: "گرین کراچی", helperType: "ngo" });
    expect(json.solved).toHaveLength(20);
    expect(json.solved[0].description).toBe("fixed 25");
    expect(json.solved[19].description).toBe("fixed 6");
    expect(Object.keys(json.solved[0]).sort()).toEqual(["areaName", "category", "description", "id", "resolvedAt", "townName"]);
  });

  it("never puts a token, a hash or an internal helper id in the JSON", async () => {
    fake.seed("complaints", [solved(1)]);
    const res = await profileReq("green-karachi");
    const text = JSON.stringify(await res.json());
    for (const secret of ["token_hash", "token", HASH1, H1, "is_verified"]) expect(text).not.toContain(secret);
  });

  it("an empty list for a helper with nothing fixed yet", async () => {
    const json = await (await profileReq("ali-khan")).json();
    expect(json.ok).toBe(true);
    expect(json.solved).toEqual([]);
  });

  it("500 when the database cannot be read", async () => {
    fake.failNext("helper_profiles", "select", "db down");
    expect((await profileReq("green-karachi")).status).toBe(500);
  });
});
