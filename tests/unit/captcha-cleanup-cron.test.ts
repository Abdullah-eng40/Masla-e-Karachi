import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { PATCH } from "@/app/api/complaints/[id]/route";
import { POST as vote } from "@/app/api/affected/route";
import { GET as cron } from "@/app/api/cron/overdue/route";
import { cleanupOrphanAfterPhotos } from "@/lib/media-cleanup";
import { CITIZEN_FIX_YES_THRESHOLD } from "@/lib/voting";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const ID = "dddddddd-0000-4000-8000-000000000001";
const AUTH_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const PHOTO = `citizen_fix_after_photo/${ID}-11111111-1111-4111-8111-111111111111.jpg`;
const publicUrl = (path: string) => `https://fake.supabase.co/storage/v1/object/public/complaint-media/${path}`;

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stubTurnstile(success: boolean) {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const claim = (body: Record<string, unknown>, ip = freshIp()) =>
  PATCH(
    new NextRequest(`http://localhost/api/complaints/${ID}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "citizen_mark_fixed", ...body }),
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
    }),
    { params: Promise.resolve({ id: ID }) }
  );

const castVote = (body: Record<string, unknown>) =>
  vote(
    new NextRequest("http://localhost/api/affected", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": freshIp() },
    })
  );

describe("masla 15: human check on claims and votes", () => {
  beforeEach(() => {
    fake.seed("complaints", [{ id: ID, status: "published", verification_round: 0, is_sensitive: false }]);
    fake.files.push({ bucket: "complaint-media", path: PHOTO });
  });

  it("a fix claim without a valid token is refused (403) and changes nothing", async () => {
    stubTurnstile(false);
    const res = await claim({ afterPhotoPath: PHOTO, turnstileToken: "bad" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("CAPTCHA_FAILED");
    expect(fake.rows("complaints")[0].status).toBe("published");
  });

  it("a fix claim with a good token is accepted, and the limit key includes the connection", async () => {
    stubTurnstile(true);
    const res = await claim({ afterPhotoPath: PHOTO, turnstileToken: "good" });
    expect(res.status).toBe(200);
    expect(fake.rows("complaints")[0].status).toBe("citizen_fix_pending_verification");
    const keys = fake.rows("rate_limit_hits").map((r) => String(r.bucket_key));
    expect(keys.some((k) => /^fix:/.test(k))).toBe(true);
    expect(keys.some((k) => new RegExp(`^fix-complaint:${ID}:.+`).test(k))).toBe(true);
  });

  it("without a Turnstile key in production no claim or vote is possible (fails closed)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect((await claim({ afterPhotoPath: PHOTO })).status).toBe(503);
    expect((await castVote({ complaintId: ID, vote: "affected" })).status).toBe(503);
  });

  it("a vote without a valid token is refused (403) and nothing is stored", async () => {
    stubTurnstile(false);
    const res = await castVote({ complaintId: ID, vote: "affected", turnstileToken: "bad" });
    expect(res.status).toBe(403);
    expect(fake.rows("complaint_votes")).toHaveLength(0);
  });

  it("a vote with a good token is stored", async () => {
    stubTurnstile(true);
    expect((await castVote({ complaintId: ID, vote: "affected", turnstileToken: "good" })).status).toBe(200);
    expect(fake.rows("complaint_votes")).toHaveLength(1);
  });

  it("a citizen claim needs more yes votes than a rejection needs no votes", () => {
    expect(CITIZEN_FIX_YES_THRESHOLD).toBeGreaterThan(5);
  });

  it("the buttons send the token", () => {
    for (const file of [
      "src/components/complaint/AffectedButton.tsx",
      "src/components/complaint/VoteButtons.tsx",
      "src/components/complaint/MarkAsFixedButton.tsx",
      "src/components/report/NearbyComplaints.tsx",
    ]) {
      expect(read(file), file).toContain("turnstileToken");
    }
  });
});

describe("masla 16: orphan after-photo cleanup", () => {
  const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const fresh = new Date().toISOString();
  const P_OLD_UNUSED = `citizen_fix_after_photo/${ID}-22222222-2222-4222-8222-222222222222.jpg`;
  const P_OLD_USED = `citizen_fix_after_photo/${ID}-33333333-3333-4333-8333-333333333333.jpg`;
  const P_NEW_UNUSED = `citizen_fix_after_photo/${ID}-44444444-4444-4444-8444-444444444444.jpg`;
  const P_DEPT_OLD = `department_after_photo/${ID}-55555555-5555-4555-8555-555555555555.jpg`;

  it("deletes old photos that no complaint uses, and keeps used and recent ones", async () => {
    fake.files.push(
      { bucket: "complaint-media", path: P_OLD_UNUSED, createdAt: old },
      { bucket: "complaint-media", path: P_OLD_USED, createdAt: old },
      { bucket: "complaint-media", path: P_NEW_UNUSED, createdAt: fresh },
      { bucket: "complaint-media", path: P_DEPT_OLD, createdAt: old }
    );
    fake.seed("complaints", [{ id: ID, status: "citizen_fix_pending_verification", after_photo_url: publicUrl(P_OLD_USED) }]);

    const result = await cleanupOrphanAfterPhotos(fake.asClient());
    expect(result).toEqual({ scanned: 3, deleted: 2 });
    expect(fake.files.map((f) => f.path).sort()).toEqual([P_NEW_UNUSED, P_OLD_USED].sort());
  });

  it("leaves a file alone when its age is unknown, and never throws", async () => {
    fake.files.push({ bucket: "complaint-media", path: P_OLD_UNUSED });
    expect(await cleanupOrphanAfterPhotos(fake.asClient())).toEqual({ scanned: 0, deleted: 0 });
    expect(fake.files).toHaveLength(1);

    fake.failNext("complaints", "select");
    fake.files[0].createdAt = old;
    await expect(cleanupOrphanAfterPhotos(fake.asClient())).resolves.toEqual({ scanned: 1, deleted: 0 });
    expect(fake.files).toHaveLength(1); // could not check usage: nothing is deleted
  });
});

describe("masla 17 and 19: the nightly cron", () => {
  const cronRequest = () =>
    cron(new NextRequest("http://localhost/api/cron/overdue", { headers: { authorization: "Bearer cron-secret-for-tests" } }));

  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "cron-secret-for-tests");
    fake.rpcResults.run_overdue_check = [{ complaint_id: ID, authority_id: AUTH_ID, kind: "overdue" }];
    fake.seed("authorities", [
      { id: AUTH_ID, name_en: "KMC", name_ur: "کے ایم سی", short_name: "KMC", contact_email: "kmc@example.org", contact_locale: "ur" },
    ]);
  });

  it("refuses without the cron secret", async () => {
    const res = await cron(new NextRequest("http://localhost/api/cron/overdue"));
    expect(res.status).toBe(401);
  });

  it("purges old rate-limit rows and deletes orphan photos, without failing the cron", async () => {
    const stale = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    fake.seed("rate_limit_hits", [
      { bucket_key: "x", created_at: stale },
      { bucket_key: "y", created_at: new Date().toISOString() },
    ]);
    fake.files.push({
      bucket: "complaint-media",
      path: `citizen_fix_after_photo/${ID}-66666666-6666-4666-8666-666666666666.jpg`,
      createdAt: stale,
    });

    const res = await cronRequest();
    const json = (await res.json()) as Record<string, number | boolean>;
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ ok: true, newlyOverdue: 1, rateLimitRowsPurged: 1, orphanPhotosDeleted: 1 });
    expect(fake.rows("rate_limit_hits").map((r) => r.bucket_key)).toEqual(["y"]);

    fake.failNext("rate_limit_hits", "delete");
    fake.failNext("complaints", "select");
    expect((await cronRequest()).status).toBe(200);
  });

  it("sends no e-mail without EMAIL_FROM and says why", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await cronRequest();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({ emailsSent: 0, emailsSkipped: 1 });
    expect(String((console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.flat().join(" "))).toContain("EMAIL_FROM");
  });

  it("uses the sender from EMAIL_FROM and the authority's language for text and links", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Masla <alerts@example.org>");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.example/");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await cronRequest();
    expect(await res.json()).toMatchObject({ emailsSent: 1 });
    const body = JSON.parse(((fetchMock.mock.calls[0] as unknown[])[1] as { body: string }).body) as { from: string; to: string[]; text: string };
    expect(body.from).toBe("Masla <alerts@example.org>");
    expect(body.to).toEqual(["kmc@example.org"]);
    expect(body.text).toContain(`https://site.example/ur/complaint/${ID}`);
    expect(body.text).toContain("کے ایم سی");
  });

  it("logs the real reason when the e-mail provider refuses", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Masla <alerts@example.org>");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ name: "validation_error", message: "The example.org domain is not verified." }), { status: 403 }))
    );
    const res = await cronRequest();
    expect(await res.json()).toMatchObject({ emailsSent: 0, emailsSkipped: 1 });
    const logged = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.flat().join(" ");
    expect(logged).toContain("domain is not verified");
    expect(logged).toContain("403");
  });
});

describe("env template and migration", () => {
  it("documents the new settings", () => {
    const env = read(".env.example");
    for (const name of ["EMAIL_FROM", "VOTE_CITIZEN_FIX_YES_THRESHOLD", "OFFICIAL_ACCESS_TOKEN"]) expect(env).toContain(name);
  });

  it("migration 0010 stores hashes only, keeps the server-only security model and reuses the audit table", () => {
    const sql = read("supabase/migrations/0010_officer_access.sql");
    expect(sql).toContain("token_hash text not null unique");
    expect(sql).not.toMatch(/\btoken text\b/);
    expect(sql).toContain("alter table public.officer_credentials enable row level security");
    expect(sql).toContain("alter table public.admin_audit_log add column if not exists actor_type");
    expect(sql).not.toMatch(/create table (if not exists )?public\.\w*audit/i);
    expect(sql).toContain("contact_locale");
  });
});
