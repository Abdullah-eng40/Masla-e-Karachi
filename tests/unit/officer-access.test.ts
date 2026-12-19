import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { POST as listComplaints } from "@/app/api/official/complaints/route";
import { PATCH } from "@/app/api/complaints/[id]/route";
import { POST as upload } from "@/app/api/upload/route";
import { readFileSync } from "node:fs";
import path from "node:path";
import { authenticateOfficer, hashOfficerToken, isOfficerTokenExpired, officialTokenMatches, officerCanAccess } from "@/lib/official-token";

const KMC = "aaaaaaaa-0000-4000-8000-000000000001";
const SSGC = "aaaaaaaa-0000-4000-8000-000000000002";
const C_KMC = "cccccccc-0000-4000-8000-000000000001";
const C_SSGC = "cccccccc-0000-4000-8000-000000000002";
const TOKEN_KMC = "mek_off_kmc_token_for_tests";
const TOKEN_SSGC = "mek_off_ssgc_token_for_tests";

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.seed("authorities", [
    { id: KMC, slug: "kmc", name_en: "KMC", name_ur: "کے ایم سی", short_name: "KMC" },
    { id: SSGC, slug: "ssgc", name_en: "SSGC", name_ur: "ایس ایس جی سی", short_name: "SSGC" },
  ]);
  fake.seed("officer_credentials", [
    { id: "o1", authority_id: KMC, label: "KMC zone 3", token_hash: hashOfficerToken(TOKEN_KMC), is_active: true },
    { id: "o2", authority_id: SSGC, label: "SSGC office", token_hash: hashOfficerToken(TOKEN_SSGC), is_active: true },
    { id: "o3", authority_id: KMC, label: "KMC old", token_hash: hashOfficerToken("revoked-token"), is_active: false },
  ]);
  fake.seed("complaints", [
    { id: C_KMC, authority_id: KMC, status: "published", verification_round: 0, category: "garbage", description: "d", area_name: "a", town_name: "t", is_sensitive: false, created_at: "2026-09-01T00:00:00Z" },
    { id: C_SSGC, authority_id: SSGC, status: "published", verification_round: 0, category: "gas", description: "d", area_name: "a", town_name: "t", is_sensitive: false, created_at: "2026-09-02T00:00:00Z" },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const list = (token?: string) =>
  listComplaints(
    new NextRequest("http://localhost/api/official/complaints", {
      method: "POST",
      headers: { "x-forwarded-for": freshIp(), ...(token ? { "x-official-token": token } : {}) },
    })
  );

const patch = (id: string, body: Record<string, unknown>, token?: string) =>
  PATCH(
    new NextRequest(`http://localhost/api/complaints/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), ...(token ? { "x-official-token": token } : {}) },
    }),
    { params: Promise.resolve({ id }) }
  );

describe("officer tokens", () => {
  it("are stored as a hash, found by hash, and refused when wrong or revoked", async () => {
    expect(hashOfficerToken(TOKEN_KMC)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(fake.rows("officer_credentials"))).not.toContain(TOKEN_KMC);
    expect(await authenticateOfficer(fake.asClient(), TOKEN_KMC)).toEqual({ id: "o1", label: "KMC zone 3", authorityId: KMC });
    expect(await authenticateOfficer(fake.asClient(), "wrong")).toBeNull();
    expect(await authenticateOfficer(fake.asClient(), "revoked-token")).toBeNull();
    expect(await authenticateOfficer(fake.asClient(), "")).toBeNull();
    expect(await authenticateOfficer(fake.asClient(), undefined)).toBeNull();
    expect(fake.rows("officer_credentials")[0].last_used_at).toBeTruthy();
  });

  it("the old shared OFFICIAL_ACCESS_TOKEN works outside production only", async () => {
    vi.stubEnv("OFFICIAL_ACCESS_TOKEN", "shared-dev-token");
    expect(officialTokenMatches("shared-dev-token")).toBe(true);
    expect(await authenticateOfficer(fake.asClient(), "shared-dev-token")).toMatchObject({ id: null, authorityId: null });

    vi.stubEnv("NODE_ENV", "production");
    expect(officialTokenMatches("shared-dev-token")).toBe(false);
    expect(await authenticateOfficer(fake.asClient(), "shared-dev-token")).toBeNull();
  });

  it("officerCanAccess only allows the officer's own authority", () => {
    const officer = { id: "o1", label: "x", authorityId: KMC };
    expect(officerCanAccess(officer, KMC)).toBe(true);
    expect(officerCanAccess(officer, SSGC)).toBe(false);
    expect(officerCanAccess(officer, null)).toBe(false);
    expect(officerCanAccess({ id: null, label: "dev", authorityId: null }, SSGC)).toBe(true);
  });
});

describe("POST /api/official/complaints", () => {
  it("answers 401 without a valid token", async () => {
    expect((await list()).status).toBe(401);
    expect((await list("nope")).status).toBe(401);
    expect((await list("revoked-token")).status).toBe(401);
  });

  it("shows an officer only the complaints and the authority of their own token", async () => {
    const res = await list(TOKEN_KMC);
    const json = (await res.json()) as { complaints: { id: string }[]; authorities: { slug: string }[]; officer: { label: string } };
    expect(res.status).toBe(200);
    expect(json.complaints.map((c) => c.id)).toEqual([C_KMC]);
    expect(json.authorities.map((a) => a.slug)).toEqual(["kmc"]);
    expect(json.officer.label).toBe("KMC zone 3");

    const other = (await (await list(TOKEN_SSGC)).json()) as { complaints: { id: string }[] };
    expect(other.complaints.map((c) => c.id)).toEqual([C_SSGC]);
  });
});

describe("PATCH department_update", () => {
  it("is refused for a complaint of another authority (same answer as a missing one)", async () => {
    const res = await patch(C_SSGC, { action: "department_update", status: "in_progress" }, TOKEN_KMC);
    expect(res.status).toBe(404);
    expect(fake.rows("complaints").find((c) => c.id === C_SSGC)?.status).toBe("published");
    expect(fake.rows("admin_audit_log")).toHaveLength(0);
  });

  it("is refused with a wrong or revoked token", async () => {
    expect((await patch(C_KMC, { action: "department_update", status: "in_progress" }, "nope")).status).toBe(401);
    expect((await patch(C_KMC, { action: "department_update", status: "in_progress" }, "revoked-token")).status).toBe(401);
  });

  it("works for the officer's own authority and writes an audit row (who, what, which complaint)", async () => {
    const res = await patch(C_KMC, { action: "department_update", status: "in_progress", note: "Team sent" }, TOKEN_KMC);
    expect(res.status).toBe(200);
    expect(fake.rows("complaints").find((c) => c.id === C_KMC)?.status).toBe("in_progress");
    expect(fake.rows("admin_audit_log")).toMatchObject([
      {
        action: "officer_status_changed",
        actor_type: "officer",
        officer_id: "o1",
        authority_id: KMC,
        admin_email: "officer:KMC zone 3",
        complaint_id: C_KMC,
        details: { from: "published", to: "in_progress", note: "Team sent" },
      },
    ]);
  });
});

describe("POST /api/upload (department proof)", () => {
  async function proofRequest(complaintId: string, token: string, size = 40) {
    const jpg = await sharp({ create: { width: size, height: size, channels: 3, background: "#336699" } }).jpeg().toBuffer();
    const form = new FormData();
    form.append("file", new File([new Uint8Array(jpg)], "proof.jpg", { type: "image/jpeg" }));
    form.append("complaintId", complaintId);
    form.append("purpose", "department_after_photo");
    return upload(
      new NextRequest("http://localhost/api/upload", {
        method: "POST",
        body: form,
        headers: { "x-forwarded-for": freshIp(), "x-official-token": token },
      })
    );
  }

  it("refuses another authority's complaint and stores nothing", async () => {
    expect((await proofRequest(C_SSGC, TOKEN_KMC)).status).toBe(404);
    expect(fake.files).toHaveLength(0);
  });

  it("accepts the officer's own complaint and writes an audit row", async () => {
    const res = await proofRequest(C_KMC, TOKEN_KMC);
    expect(res.status).toBe(201);
    expect(fake.files).toHaveLength(1);
    expect(fake.rows("admin_audit_log")).toMatchObject([{ action: "officer_after_photo_uploaded", actor_type: "officer", authority_id: KMC }]);
  });

  it("answers 503 (not 429) and stores nothing when the rate-limit table is broken", async () => {
    fake.failNext("rate_limit_hits", "insert");
    const res = await proofRequest(C_KMC, TOKEN_KMC);
    expect(res.status).toBe(503);
    expect(fake.files).toHaveLength(0);
  });

  it("refuses a request larger than 4 MB before reading it", async () => {
    const res = await upload(
      new NextRequest("http://localhost/api/upload", {
        method: "POST",
        body: "x",
        headers: { "x-forwarded-for": freshIp(), "content-length": String(5 * 1024 * 1024) },
      })
    );
    expect(res.status).toBe(413);
  });
});

describe("scripts/create-officer.mjs", () => {
  it("hashes tokens exactly like the server and rejects unsafe input", async () => {
    const script = await import("../../scripts/create-officer.mjs");
    const token = script.generateToken();
    expect(token).toMatch(/^mek_off_[0-9a-f]{64}$/);
    expect(script.hashToken(token)).toBe(hashOfficerToken(token));
    expect(script.generateToken()).not.toBe(token);

    const sql = script.buildInsertSql("kmc", "KMC zone 3", script.hashToken(token));
    expect(sql).toContain("where slug = 'kmc'");
    expect(sql).not.toContain(token);
    expect(() => script.buildInsertSql("k'mc", "x", "0".repeat(64))).toThrow();
    expect(() => script.buildInsertSql("kmc", "x'; drop table x;--", "0".repeat(64))).toThrow();
    expect(() => script.buildInsertSql("kmc", "ok", "not-a-hash")).toThrow();
  });
});

describe("officer token expiry", () => {
  const HOUR = 60 * 60 * 1000;
  const seedToken = (token: string, expires_at?: string | null) =>
    fake.seed("officer_credentials", [
      { id: `exp-${token}`, authority_id: KMC, label: `label ${token}`, token_hash: hashOfficerToken(token), is_active: true, ...(expires_at === undefined ? {} : { expires_at }) },
    ]);

  it("an expired token is refused (null), like a wrong token, and last_used_at is not touched", async () => {
    seedToken("expired-token", new Date(Date.now() - HOUR).toISOString());
    expect(await authenticateOfficer(fake.asClient(), "expired-token")).toBeNull();
    expect(fake.rows("officer_credentials").find((r) => r.id === "exp-expired-token")?.last_used_at).toBeUndefined();
  });

  it("a future expiry works", async () => {
    seedToken("future-token", new Date(Date.now() + HOUR).toISOString());
    expect(await authenticateOfficer(fake.asClient(), "future-token")).toEqual({ id: "exp-future-token", label: "label future-token", authorityId: KMC });
  });

  it("null expiry and a missing field (old tokens) keep working", async () => {
    seedToken("null-token", null);
    seedToken("missing-token");
    expect(await authenticateOfficer(fake.asClient(), "null-token")).toMatchObject({ authorityId: KMC });
    expect(await authenticateOfficer(fake.asClient(), "missing-token")).toMatchObject({ authorityId: KMC });
    expect(await authenticateOfficer(fake.asClient(), TOKEN_KMC)).toMatchObject({ id: "o1" }); // seeded without expires_at
  });

  it("isOfficerTokenExpired: boundary, no expiry and unreadable values (fail closed)", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(isOfficerTokenExpired(null, now)).toBe(false);
    expect(isOfficerTokenExpired(undefined, now)).toBe(false);
    expect(isOfficerTokenExpired("2026-06-01T00:00:01Z", now)).toBe(false);
    expect(isOfficerTokenExpired("2026-06-01T00:00:00Z", now)).toBe(true);
    expect(isOfficerTokenExpired("2026-05-31T23:59:59Z", now)).toBe(true);
    expect(isOfficerTokenExpired("garbage", now)).toBe(true);
  });

  it("an expired token gets the very same 401 answer as a wrong token (API)", async () => {
    seedToken("expired-api", new Date(Date.now() - HOUR).toISOString());
    const wrong = await list("nope");
    const expired = await list("expired-api");
    expect(expired.status).toBe(401);
    expect(await expired.json()).toEqual(await wrong.json());
    expect((await patch(C_KMC, { action: "department_update", status: "in_progress" }, "expired-api")).status).toBe(401);
    expect(fake.rows("complaints").find((c) => c.id === C_KMC)?.status).toBe("published");
  });

  it("the dev shared token is unaffected by expiry", async () => {
    vi.stubEnv("OFFICIAL_ACCESS_TOKEN", "shared-dev-token");
    expect(await authenticateOfficer(fake.asClient(), "shared-dev-token")).toMatchObject({ id: null });
  });

  it("migration 0015 is idempotent and adds a nullable expires_at", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/migrations/0015_officer_token_expiry.sql"), "utf8");
    expect(sql).toContain("add column if not exists expires_at timestamptz;");
    expect(sql).not.toMatch(/not null/i);
  });
});

describe("scripts/create-officer.mjs - expiry", () => {
  const HASH = "0".repeat(64);

  it("puts expires_at into the SQL when days > 0 and leaves it out for 0 or no days (old 3-argument call)", async () => {
    const script = await import("../../scripts/create-officer.mjs");
    const withDays = script.buildInsertSql("kmc", "KMC zone 3", HASH, 90);
    expect(withDays).toContain("expires_at");
    expect(withDays).toContain("now() + interval '90 days'");
    expect(withDays).toContain("where slug = 'kmc'");
    for (const sql of [script.buildInsertSql("kmc", "KMC zone 3", HASH, 0), script.buildInsertSql("kmc", "KMC zone 3", HASH)]) {
      expect(sql).not.toContain("expires_at");
      expect(sql).toContain(`'${HASH}' from public.authorities`);
    }
  });

  it("validates days: whole number 0-365 only; default is 90", async () => {
    const script = await import("../../scripts/create-officer.mjs");
    expect(script.parseDays(undefined)).toBe(90);
    expect(script.parseDays("0")).toBe(0);
    expect(script.parseDays("365")).toBe(365);
    for (const bad of ["-1", "366", "1.5", "abc", "", "9e2", "1; drop table x"]) expect(() => script.parseDays(bad), bad).toThrow();
    for (const bad of [-1, 366, 1.5, Number.NaN]) expect(() => script.buildInsertSql("kmc", "x", HASH, bad), String(bad)).toThrow();
  });

  it("the command line prints the expiry date, the SQL and a rotation hint; 2 arguments still work", async () => {
    const { execFileSync } = await import("node:child_process");
    const run = (...args: string[]) => execFileSync("node", ["scripts/create-officer.mjs", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const two = run("kmc", "KMC zone 3");
    expect(two).toContain("Expires: in 90 days");
    expect(two).toContain("expires_at");
    expect(two).toMatch(/revoke the old one|only then revoke/);
    expect(run("kmc", "KMC zone 3", "0")).toContain("Expires: never");
    expect(run("kmc", "KMC zone 3", "30")).toContain("interval '30 days'");
    expect(() => run("kmc", "KMC zone 3", "400")).toThrow();
  });
});
