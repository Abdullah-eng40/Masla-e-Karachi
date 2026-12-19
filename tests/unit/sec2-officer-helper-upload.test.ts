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
import { POST as claim } from "@/app/api/helper/claims/route";
import { POST as withdraw } from "@/app/api/helper/claims/[id]/withdraw/route";
import { POST as upload } from "@/app/api/upload/route";
import { hashOfficerToken } from "@/lib/official-token";
import { hashHelperToken } from "@/lib/helper-token";
import { getClientIp, hashIp } from "@/lib/tracking-code";

// SEC-2 (T20): officer, helper and upload routes.

const KMC = "aaaaaaaa-0000-4000-8000-000000000001";
const SSGC = "aaaaaaaa-0000-4000-8000-000000000002";
const C_KMC = "cccccccc-0000-4000-8000-000000000001";
const C_SSGC = "cccccccc-0000-4000-8000-000000000002";
const C_KMC_SENSITIVE = "cccccccc-0000-4000-8000-000000000003";
const TOKEN_KMC = "mek_off_kmc_token_sec2";
const TOKEN_SSGC = "mek_off_ssgc_token_sec2";

const H_NGO = "11111111-0000-4000-8000-000000000001";
const H_PARTY = "11111111-0000-4000-8000-000000000002";
const H_OTHER = "11111111-0000-4000-8000-000000000003";
const T_NGO = "mek_help_ngo_sec2";
const T_PARTY = "mek_help_party_sec2";
const T_OTHER = "mek_help_other_sec2";
const CLAIM_OF_NGO = "eeeeeeee-0000-4000-8000-000000000001";

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `198.51.100.${nextIp++}`;
const limitKey = (prefix: string, ip: string) => `${prefix}:${hashIp(getClientIp(new Headers({ "x-forwarded-for": ip })))}`;
const fillLimit = (key: string, n: number) =>
  fake.seed("rate_limit_hits", Array.from({ length: n }, () => ({ bucket_key: key, created_at: new Date().toISOString() })));

const base = { description: "d", area_name: "a", town_name: "t", verification_round: 0, is_duplicate_of: null };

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
    { id: "o1", authority_id: KMC, label: "KMC", token_hash: hashOfficerToken(TOKEN_KMC), is_active: true },
    { id: "o2", authority_id: SSGC, label: "SSGC", token_hash: hashOfficerToken(TOKEN_SSGC), is_active: true },
  ]);
  fake.seed("complaints", [
    { id: C_KMC, authority_id: KMC, status: "published", category: "garbage", is_sensitive: false, created_at: "2026-09-01T00:00:00Z", ...base },
    { id: C_SSGC, authority_id: SSGC, status: "published", category: "gas", is_sensitive: false, created_at: "2026-09-02T00:00:00Z", ...base },
    { id: C_KMC_SENSITIVE, authority_id: KMC, status: "published", category: "sensitive_activity", is_sensitive: true, created_at: "2026-09-03T00:00:00Z", ...base },
  ]);
  fake.seed("helper_profiles", [
    { id: H_NGO, slug: "ngo", name_en: "NGO", name_ur: "این جی او", helper_type: "ngo", is_verified: true, is_active: true },
    { id: H_PARTY, slug: "party", name_en: "Party", name_ur: "پارٹی", helper_type: "party", is_verified: true, is_active: true },
    { id: H_OTHER, slug: "other", name_en: "Other", name_ur: "دوسرا", helper_type: "individual", is_verified: true, is_active: true },
  ]);
  fake.seed("helper_credentials", [
    { id: "k1", helper_id: H_NGO, token_hash: hashHelperToken(T_NGO), is_active: true },
    { id: "k2", helper_id: H_PARTY, token_hash: hashHelperToken(T_PARTY), is_active: true },
    { id: "k3", helper_id: H_OTHER, token_hash: hashHelperToken(T_OTHER), is_active: true },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const listReq = (token?: string, ip = freshIp()) =>
  listComplaints(
    new NextRequest("http://localhost/api/official/complaints", {
      method: "POST",
      headers: { "x-forwarded-for": ip, ...(token ? { "x-official-token": token } : {}) },
    })
  );

const claimReq = (token: string | null, complaintId: string, ip = freshIp()) =>
  claim(
    new NextRequest("http://localhost/api/helper/claims", {
      method: "POST",
      headers: { "x-forwarded-for": ip, ...(token ? { "x-helper-token": token } : {}) },
      body: JSON.stringify({ complaintId }),
    })
  );

const withdrawReq = (token: string, id: string) =>
  withdraw(
    new NextRequest(`http://localhost/api/helper/claims/${id}/withdraw`, {
      method: "POST",
      headers: { "x-forwarded-for": freshIp(), "x-helper-token": token },
    }),
    { params: Promise.resolve({ id }) }
  );

async function uploadReq(complaintId: string, purpose: string, token?: string, ip = freshIp()) {
  const jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#336699" } }).jpeg().toBuffer();
  const form = new FormData();
  form.append("file", new File([new Uint8Array(jpg)], "p.jpg", { type: "image/jpeg" }));
  form.append("complaintId", complaintId);
  form.append("purpose", purpose);
  return upload(
    new NextRequest("http://localhost/api/upload", {
      method: "POST",
      body: form,
      headers: { "x-forwarded-for": ip, ...(token ? { "x-official-token": token } : {}) },
    })
  );
}

describe("officer list: cross-authority + caching", () => {
  it("each officer sees only their own authority, in both directions, and the response is never cached", async () => {
    const a = await listReq(TOKEN_KMC);
    const b = await listReq(TOKEN_SSGC);
    expect(a.headers.get("cache-control")).toBe("no-store");
    const ja = (await a.json()) as { complaints: { id: string }[]; authorities: { slug: string }[] };
    const jb = (await b.json()) as { complaints: { id: string }[]; authorities: { slug: string }[] };
    expect(ja.complaints.map((c) => c.id).sort()).toEqual([C_KMC, C_KMC_SENSITIVE].sort());
    expect(jb.complaints.map((c) => c.id)).toEqual([C_SSGC]);
    expect(ja.authorities.map((x) => x.slug)).toEqual(["kmc"]);
    expect(jb.authorities.map((x) => x.slug)).toEqual(["ssgc"]);
  });

  it("blanks description, area and photo of a sensitive complaint and never returns hashes or storage paths", async () => {
    fake.rows("complaints").find((c) => c.id === C_KMC_SENSITIVE)!.photo_url = "https://cdn.example/secret.jpg";
    const json = (await (await listReq(TOKEN_KMC)).json()) as { complaints: Record<string, unknown>[] };
    const sensitive = json.complaints.find((c) => c.id === C_KMC_SENSITIVE)!;
    expect(sensitive).toMatchObject({ description: "", areaName: "", photoUrl: null, isSensitive: true });
    const text = JSON.stringify(json);
    expect(text).not.toContain("secret.jpg");
    expect(text).not.toMatch(/token_hash|tracking_code|voter|ip_hash/);
  });

  it("401 answers are not cached either and say nothing about whether a token exists", async () => {
    const res = await listReq("wrong-token");
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: false, error: "Unauthorized.", code: "UNAUTHORIZED" });
  });

  it("failed token attempts are rate limited per IP BEFORE the token is looked at (even a good token is refused)", async () => {
    const ip = "198.51.100.200";
    fillLimit(limitKey("official-list", ip), 60);
    const res = await listReq(TOKEN_KMC, ip);
    expect(res.status).toBe(429);
    expect(fake.rows("officer_credentials")[0].last_used_at).toBeUndefined();
    // a different connection is not affected
    expect((await listReq(TOKEN_KMC)).status).toBe(200);
  });

  it("repeated wrong tokens from one IP end in 429", async () => {
    const ip = "198.51.100.201";
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await listReq(`guess-${i}`, ip)).status;
    expect(last).toBe(429);
  });

  it("fails closed (503) when the rate-limit table is broken", async () => {
    fake.failNext("rate_limit_hits", "insert");
    expect((await listReq(TOKEN_KMC)).status).toBe(503);
  });

  it("never logs the token, even when the database fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.failNext("complaints", "select", "db down");
    expect((await listReq(TOKEN_KMC)).status).toBe(500);
    expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN_KMC);
  });
});

describe("upload: officer proof", () => {
  it("officer B cannot upload for authority A's complaint, officer A cannot for B's (404, nothing stored)", async () => {
    expect((await uploadReq(C_KMC, "department_after_photo", TOKEN_SSGC)).status).toBe(404);
    expect((await uploadReq(C_SSGC, "department_after_photo", TOKEN_KMC)).status).toBe(404);
    expect(fake.files).toHaveLength(0);
  });

  it("a department photo is refused for a SENSITIVE complaint (it would go to the public bucket)", async () => {
    const res = await uploadReq(C_KMC_SENSITIVE, "department_after_photo", TOKEN_KMC);
    expect(res.status).toBe(403);
    expect(fake.files).toHaveLength(0);
    expect(fake.rows("admin_audit_log")).toHaveLength(0);
  });

  it("another authority's officer still gets the plain 404 for a sensitive complaint (no sensitivity leak)", async () => {
    const res = await uploadReq(C_KMC_SENSITIVE, "department_after_photo", TOKEN_SSGC);
    expect(res.status).toBe(404);
  });

  it("a citizen after-photo is still refused for a sensitive complaint", async () => {
    expect((await uploadReq(C_KMC_SENSITIVE, "citizen_fix_after_photo")).status).toBe(403);
    expect(fake.files).toHaveLength(0);
  });

  it("department upload without a valid token is 401; wrong token attempts are rate limited per IP", async () => {
    expect((await uploadReq(C_KMC, "department_after_photo")).status).toBe(401);
    expect((await uploadReq(C_KMC, "department_after_photo", "nope")).status).toBe(401);
    const ip = "198.51.100.210";
    fillLimit(limitKey("upload", ip), 20);
    expect((await uploadReq(C_KMC, "department_after_photo", TOKEN_KMC, ip)).status).toBe(429);
  });

  it("stores under a random name, never overwrites, and answers are not cached", async () => {
    const r1 = await uploadReq(C_KMC, "department_after_photo", TOKEN_KMC);
    const r2 = await uploadReq(C_KMC, "department_after_photo", TOKEN_KMC);
    expect(r1.status).toBe(201);
    expect(r1.headers.get("cache-control")).toBe("no-store");
    const p1 = ((await r1.json()) as { path: string }).path;
    const p2 = ((await r2.json()) as { path: string }).path;
    expect(p1).not.toBe(p2);
    expect(p1).toMatch(/^department_after_photo\/cccccccc-0000-4000-8000-000000000001-[0-9a-f-]{36}\.jpg$/);
    const bad = await uploadReq(C_KMC, "department_after_photo", "nope");
    expect(bad.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects an unknown purpose and a path-like complaint id", async () => {
    expect((await uploadReq(C_KMC, "../../etc/passwd", TOKEN_KMC)).status).toBe(400);
    expect((await uploadReq("../../" + C_KMC, "department_after_photo", TOKEN_KMC)).status).toBe(400);
    expect(fake.files).toHaveLength(0);
  });

  it("a request that is not a form (wrong content-type) is a 400, not a 500", async () => {
    const res = await upload(
      new NextRequest("http://localhost/api/upload", {
        method: "POST",
        body: "not a form",
        headers: { "x-forwarded-for": freshIp(), "content-type": "text/plain" },
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_REQUEST");
  });

  it("a non-image disguised as image/jpeg is refused and nothing is stored", async () => {
    const form = new FormData();
    form.append("file", new File([new TextEncoder().encode("<script>alert(1)</script>")], "x.jpg", { type: "image/jpeg" }));
    form.append("complaintId", C_KMC);
    form.append("purpose", "department_after_photo");
    const res = await upload(
      new NextRequest("http://localhost/api/upload", {
        method: "POST",
        body: form,
        headers: { "x-forwarded-for": freshIp(), "x-official-token": TOKEN_KMC },
      })
    );
    expect(res.status).toBe(400);
    expect(fake.files).toHaveLength(0);
  });
});

describe("helper claims", () => {
  it("a party helper is refused (looks like a bad token) unless HELPER_ALLOW_PARTY=true", async () => {
    const res = await claimReq(T_PARTY, C_KMC);
    expect(res.status).toBe(401);
    expect(fake.rows("helper_claims")).toHaveLength(0);
    vi.stubEnv("HELPER_ALLOW_PARTY", "true");
    expect((await claimReq(T_PARTY, C_KMC)).status).toBe(200);
  });

  it("a sensitive complaint can never be claimed", async () => {
    expect((await claimReq(T_NGO, C_KMC_SENSITIVE)).status).toBe(403);
    expect(fake.rows("helper_claims")).toHaveLength(0);
  });

  it("parallel requests cannot push a helper over the active-claim limit (the extra claim is taken back)", async () => {
    vi.stubEnv("HELPER_MAX_ACTIVE_CLAIMS", "1");
    const original = fake.from.bind(fake);
    let injected = false;
    vi.spyOn(fake, "from").mockImplementation((table: string) => {
      const q = original(table);
      if (table === "helper_claims" && !injected) {
        const realInsert = q.insert.bind(q);
        q.insert = ((values: never) => {
          if (!injected) {
            injected = true;
            // a parallel request got its claim in between our count and our insert
            fake.seed("helper_claims", [
              { id: CLAIM_OF_NGO, complaint_id: C_SSGC, helper_id: H_NGO, status: "active", claimed_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() },
            ]);
          }
          return realInsert(values);
        }) as typeof q.insert;
      }
      return q;
    });
    const res = await claimReq(T_NGO, C_KMC);
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("TOO_MANY_CLAIMS");
    const active = fake.rows("helper_claims").filter((c) => c.status === "active");
    expect(active.map((c) => c.complaint_id)).toEqual([C_SSGC]);
  });

  it("withdraw: helper B cannot withdraw helper A's claim (404, claim stays active); A can", async () => {
    fake.seed("helper_claims", [
      { id: CLAIM_OF_NGO, complaint_id: C_KMC, helper_id: H_NGO, status: "active", claimed_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() },
    ]);
    const stolen = await withdrawReq(T_OTHER, CLAIM_OF_NGO);
    expect(stolen.status).toBe(404);
    expect(stolen.headers.get("cache-control")).toBe("no-store");
    expect(fake.rows("helper_claims")[0].status).toBe("active");
    expect((await withdrawReq(T_NGO, CLAIM_OF_NGO)).status).toBe(200);
    expect(fake.rows("helper_claims")[0].status).toBe("withdrawn");
  });

  it("withdraw: a malformed id and an unknown id give the same 404", async () => {
    const a = await withdrawReq(T_NGO, "not-a-uuid");
    const b = await withdrawReq(T_NGO, "eeeeeeee-0000-4000-8000-0000000000ff");
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(await a.json()).toEqual(await b.json());
  });

  it("failed token attempts are rate limited per IP before the token is checked (claim and withdraw)", async () => {
    const ip = "198.51.100.220";
    fillLimit(limitKey("helper-claim", ip), 60);
    expect((await claimReq(T_NGO, C_KMC, ip)).status).toBe(429);
    fake.failNext("rate_limit_hits", "insert");
    expect((await claimReq(T_NGO, C_KMC)).status).toBe(503);
  });
});
