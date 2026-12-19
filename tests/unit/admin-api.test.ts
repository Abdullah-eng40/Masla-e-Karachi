import { createHash } from "crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FakeSupabase } from "../helpers/fake-supabase";
import { ADMIN_COOKIE, createSessionToken, hashPassword, verifyPassword } from "@/lib/admin-auth";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

// Same module, but burnPasswordCheck is wrapped so a test can see that it ran (behaviour unchanged).
vi.mock("@/lib/admin-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin-auth")>();
  return { ...actual, burnPasswordCheck: vi.fn(actual.burnPasswordCheck) };
});
import { burnPasswordCheck } from "@/lib/admin-auth";

import { POST as login } from "@/app/api/admin/login/route";
import { POST as logout } from "@/app/api/admin/logout/route";
import { GET as session } from "@/app/api/admin/session/route";
import { GET as queue } from "@/app/api/admin/complaints/route";
import { POST as moderate } from "@/app/api/admin/complaints/[id]/moderate/route";
import { GET as media } from "@/app/api/admin/complaints/[id]/media/route";
import { GET as messages } from "@/app/api/admin/messages/route";
import { PATCH as patchMessage } from "@/app/api/admin/messages/[id]/route";
import { GET as audit } from "@/app/api/admin/audit/route";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const C_PENDING = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const C_SENSITIVE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C_PUBLISHED = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const M_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const PASSWORD = "correct horse battery";

let fake: FakeSupabase;
let adminRow: Record<string, unknown>;
const signedUrls: { bucket: string; path: string; seconds: number }[] = [];

function install(f: FakeSupabase) {
  // The shared fake has no createSignedUrl; add it for this test file only.
  Object.assign(f, {
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, seconds: number) => {
          signedUrls.push({ bucket, path, seconds });
          return { data: { signedUrl: `https://fake.supabase.co/signed/${bucket}/${path}?token=t` }, error: null };
        },
      }),
    },
  });
  state.fake = f;
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = "test-secret-test-secret-test-secret-123";
  signedUrls.length = 0;
  adminRow = { id: ADMIN_ID, email: "mod@example.com", role: "moderator", is_active: true, password_hash: hashPassword(PASSWORD) };
  fake = new FakeSupabase()
    .seed("admin_users", [adminRow])
    .seed("complaints", [
      { id: C_PENDING, category: "garbage", description: "Rubbish pile", area_name: "Block 5", town_name: "Gulshan", latitude: 24.9, longitude: 67.1,
        status: "pending_review", is_sensitive: false, photo_url: "https://fake.supabase.co/storage/v1/object/public/complaint-media/reports/a.jpg",
        video_url: null, created_at: "2026-09-01T00:00:00Z", authority: null },
      { id: C_SENSITIVE, category: "sensitive_activity", description: "Secret address details", area_name: "Exact street 12", town_name: "Karachi", latitude: 24.8, longitude: 67.0,
        status: "pending_review", is_sensitive: true, photo_url: `private:reports/${C_SENSITIVE}.jpg`, video_url: null,
        created_at: "2026-09-02T00:00:00Z", authority: null },
      { id: C_PUBLISHED, category: "garbage", description: "Old", area_name: "Block 1", town_name: "Gulshan", latitude: 24.9, longitude: 67.1,
        status: "published", is_sensitive: false, photo_url: null, video_url: null, created_at: "2026-08-01T00:00:00Z", authority: null },
    ])
    .seed("contact_messages", [
      { id: M_ID, kind: "takedown", message: "Please remove this report", complaint_ref: "abc", complaint_id: C_PUBLISHED, reply_contact: "me@example.com", status: "new", created_at: "2026-09-03T00:00:00Z" },
    ]);
  install(fake);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const HOST = "localhost";
function req(url: string, opts: { method?: string; body?: unknown; cookie?: string | null; origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { host: HOST, "x-forwarded-for": opts.ip ?? "203.0.113.9" };
  const origin = opts.origin === undefined ? `http://${HOST}` : opts.origin;
  if (origin) headers.origin = origin;
  if (opts.cookie) headers.cookie = `${ADMIN_COOKIE}=${opts.cookie}`;
  return new NextRequest(`http://${HOST}${url}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const goodCookie = () => createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string }) as string;
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const auditActions = () => fake.rows("admin_audit_log").map((r) => r.action);

describe("passwords", () => {
  it("hashes with scrypt and verifies only the right password", () => {
    const hash = hashPassword(PASSWORD);
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(hash).not.toContain(PASSWORD);
    expect(verifyPassword(PASSWORD, hash)).toBe(true);
    expect(verifyPassword("wrong password!!", hash)).toBe(false);
    expect(verifyPassword(PASSWORD, "not-a-hash")).toBe(false);
  });

  it("scripts/create-admin.mjs makes hashes the server accepts", async () => {
    const script = await import(join(process.cwd(), "scripts/create-admin.mjs"));
    const hash = script.hashPassword(PASSWORD) as string;
    expect(verifyPassword(PASSWORD, hash)).toBe(true);
    const sql = script.buildInsertSql("Mod@Example.com", "moderator", hash) as string;
    expect(sql).toContain("'mod@example.com'");
    expect(sql).not.toContain(PASSWORD);
    expect(() => script.buildInsertSql("bad", "moderator", hash)).toThrow();
    expect(() => script.buildInsertSql("a@b.co", "root", hash)).toThrow();
  });
});

describe("POST /api/admin/login", () => {
  it("signs in with the right password and sets an httpOnly, SameSite=Strict cookie", async () => {
    const res = await login(req("/api/admin/login", { method: "POST", body: { email: "MOD@example.com", password: PASSWORD } }));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${ADMIN_COOKIE}=`);
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=strict");
    expect(auditActions()).toEqual(["login"]);
    expect(fake.rows("admin_users")[0].last_login_at).toBeTruthy();
  });

  it("gives the same answer for a wrong password and an unknown e-mail", async () => {
    const wrongPassword = await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: "nope-nope-nope" } }));
    const unknownEmail = await login(req("/api/admin/login", { method: "POST", body: { email: "who@example.com", password: "nope-nope-nope" } }));
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
    expect(wrongPassword.headers.get("set-cookie")).toBeNull();
  });

  it("refuses a deactivated account even with the right password", async () => {
    fake.rows("admin_users")[0].is_active = false;
    const res = await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: PASSWORD } }));
    expect(res.status).toBe(401);
  });

  it("limits repeated attempts from one IP", async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: "bad-bad-bad" }, ip: "198.51.100.7" }))).status;
    }
    expect(last).toBe(429);
  });

  it("refuses a cross-site request and a missing secret", async () => {
    const cross = await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: PASSWORD }, origin: "https://evil.example" }));
    expect(cross.status).toBe(403);
    delete process.env.ADMIN_SESSION_SECRET;
    const unset = await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: PASSWORD } }));
    expect(unset.status).toBe(503);
  });
});

describe("admin API needs a valid admin", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["session", () => session(req("/api/admin/session"))],
    ["queue", () => queue(req("/api/admin/complaints"))],
    ["messages", () => messages(req("/api/admin/messages"))],
    ["audit", () => audit(req("/api/admin/audit"))],
    ["moderate", () => moderate(req(`/api/admin/complaints/${C_PENDING}/moderate`, { method: "POST", body: { action: "approve" } }), params(C_PENDING))],
    ["media", () => media(req(`/api/admin/complaints/${C_SENSITIVE}/media`), params(C_SENSITIVE))],
    ["patch message", () => patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "closed" } }), params(M_ID))],
  ];

  it.each(calls)("%s: 401 without a cookie", async (_name, call) => {
    expect((await call()).status).toBe(401);
  });

  it("rejects a forged signature, an expired cookie, an unknown user and a deactivated user", async () => {
    const good = goodCookie();
    const forged = good.slice(0, -4) + (good.endsWith("0000") ? "1111" : "0000");
    expect((await session(req("/api/admin/session", { cookie: forged }))).status).toBe(401);

    const expired = createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string }, Date.now() - 9 * 3600 * 1000) as string;
    expect((await session(req("/api/admin/session", { cookie: expired }))).status).toBe(401);

    const unknown = createSessionToken({ id: OTHER_ID, password_hash: adminRow.password_hash as string }) as string;
    expect((await session(req("/api/admin/session", { cookie: unknown }))).status).toBe(401);

    fake.rows("admin_users")[0].is_active = false;
    expect((await session(req("/api/admin/session", { cookie: good }))).status).toBe(401);
  });

  it("a password change ends old sessions", async () => {
    const old = goodCookie();
    fake.rows("admin_users")[0].password_hash = hashPassword("a brand new password");
    expect((await session(req("/api/admin/session", { cookie: old }))).status).toBe(401);
  });

  it("accepts the right cookie", async () => {
    const res = await session(req("/api/admin/session", { cookie: goodCookie() }));
    expect(res.status).toBe(200);
    expect((await res.json()).admin).toEqual({ email: "mod@example.com", role: "moderator" });
  });

  it("blocks mutating requests that do not come from our own site", async () => {
    const res = await moderate(
      req(`/api/admin/complaints/${C_PENDING}/moderate`, { method: "POST", body: { action: "approve" }, cookie: goodCookie(), origin: "https://evil.example" }),
      params(C_PENDING)
    );
    expect(res.status).toBe(403);
    expect(fake.rows("complaints")[0].status).toBe("pending_review");
  });

  it("logout clears the cookie", async () => {
    const res = await logout(req("/api/admin/logout", { method: "POST", body: {} }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").toContain(`${ADMIN_COOKIE}=;`);
  });
});

describe("moderation queue", () => {
  it("lists pending reports, oldest first, with full text for the moderator", async () => {
    const res = await queue(req("/api/admin/complaints", { cookie: goodCookie() }));
    const { complaints } = await res.json();
    expect(complaints.map((c: { id: string }) => c.id)).toEqual([C_PENDING, C_SENSITIVE]);
    const sensitive = complaints[1];
    expect(sensitive.description).toBe("Secret address details");
    expect(sensitive.hasPhoto).toBe(true);
  });

  it("never puts a URL or storage path of sensitive media in the list", async () => {
    const body = JSON.stringify(await (await queue(req("/api/admin/complaints", { cookie: goodCookie() }))).json());
    expect(body).not.toContain("private:");
    expect(body).not.toContain(`${C_SENSITIVE}.jpg`);
  });

  it("rejects an unknown status filter", async () => {
    expect((await queue(req("/api/admin/complaints?status=hacked", { cookie: goodCookie() }))).status).toBe(400);
  });
});

describe("POST /api/admin/complaints/[id]/moderate", () => {
  const decide = (id: string, body: unknown) =>
    moderate(req(`/api/admin/complaints/${id}/moderate`, { method: "POST", body, cookie: goodCookie() }), params(id));
  const row = (id: string) => fake.rows("complaints").find((c) => c.id === id)!;

  it("approve: publishes, sets published_at, adds a timeline row and an audit row", async () => {
    const res = await decide(C_PENDING, { action: "approve" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, status: "published", auditLogged: true });
    expect(row(C_PENDING).status).toBe("published");
    expect(typeof row(C_PENDING).published_at).toBe("string");
    expect(fake.rows("status_updates")).toMatchObject([{ complaint_id: C_PENDING, status: "published" }]);
    expect(fake.rows("admin_audit_log")).toMatchObject([{ action: "complaint_approved", complaint_id: C_PENDING, admin_email: "mod@example.com" }]);
  });

  it("reject: needs a reason, stores it on the timeline", async () => {
    expect((await decide(C_PENDING, { action: "reject" })).status).toBe(400);
    expect(row(C_PENDING).status).toBe("pending_review");

    const res = await decide(C_PENDING, { action: "reject", note: "Not a Karachi problem" });
    expect(res.status).toBe(200);
    expect(row(C_PENDING).status).toBe("rejected");
    expect(fake.rows("status_updates")[0]).toMatchObject({ status: "rejected", note: "Not a Karachi problem" });
    expect(auditActions()).toEqual(["complaint_rejected"]);
  });

  it("duplicate: needs a real, different complaint and records the link", async () => {
    expect((await decide(C_PENDING, { action: "duplicate", duplicateOf: C_PENDING })).status).toBe(400);
    expect((await decide(C_PENDING, { action: "duplicate", duplicateOf: "not-an-id" })).status).toBe(400);
    expect((await decide(C_PENDING, { action: "duplicate", duplicateOf: OTHER_ID })).status).toBe(400);

    const res = await decide(C_PENDING, { action: "duplicate", duplicateOf: C_PUBLISHED });
    expect(res.status).toBe(200);
    expect(row(C_PENDING)).toMatchObject({ status: "rejected", is_duplicate_of: C_PUBLISHED });
    expect(auditActions()).toEqual(["complaint_marked_duplicate"]);
  });

  it("cannot decide the same complaint twice or one that is already public", async () => {
    expect((await decide(C_PENDING, { action: "approve" })).status).toBe(200);
    expect((await decide(C_PENDING, { action: "reject", note: "late" })).status).toBe(409);
    expect((await decide(C_PUBLISHED, { action: "approve" })).status).toBe(409);
    expect(row(C_PENDING).status).toBe("published");
    expect(auditActions()).toEqual(["complaint_approved"]);
  });

  it("404 for an unknown complaint, 400 for bad input", async () => {
    expect((await decide(OTHER_ID, { action: "approve" })).status).toBe(404);
    expect((await decide("nope", { action: "approve" })).status).toBe(400);
    expect((await decide(C_PENDING, { action: "delete" })).status).toBe(400);
    expect((await decide(C_PENDING, { action: "reject", note: "x".repeat(301) })).status).toBe(400);
  });

  it("still answers ok but warns when the audit row could not be saved", async () => {
    fake.failNext("admin_audit_log", "insert");
    const res = await decide(C_PENDING, { action: "approve" });
    expect(res.status).toBe(200);
    expect((await res.json()).auditLogged).toBe(false);
  });
});

describe("sensitive media viewer", () => {
  const view = (id: string, cookie: string | null = goodCookie(), query = "") =>
    media(req(`/api/admin/complaints/${id}/media${query}`, { cookie }), params(id));

  it("gives an admin a 60 second signed link from the PRIVATE bucket and logs the view", async () => {
    const res = await view(C_SENSITIVE);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.url).toContain("/signed/complaint-media-private/");
    expect(body.expiresInSeconds).toBe(60);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(signedUrls).toEqual([{ bucket: "complaint-media-private", path: `reports/${C_SENSITIVE}.jpg`, seconds: 60 }]);
    expect(fake.rows("admin_audit_log")).toMatchObject([{ action: "sensitive_media_viewed", complaint_id: C_SENSITIVE }]);
  });

  it("gives no link when the audit row cannot be written", async () => {
    fake.failNext("admin_audit_log", "insert");
    const res = await view(C_SENSITIVE);
    expect(res.status).toBe(503);
    expect(signedUrls).toEqual([]);
  });

  it("gives nothing without an admin cookie", async () => {
    expect((await view(C_SENSITIVE, null)).status).toBe(401);
    expect(signedUrls).toEqual([]);
  });

  it("returns the public URL for a normal complaint and 404 when there is no file", async () => {
    const ok = await view(C_PENDING);
    expect((await ok.json()).url).toContain("/complaint-media/reports/a.jpg");
    expect(signedUrls).toEqual([]);
    expect((await view(C_PUBLISHED)).status).toBe(404);
    expect((await view(C_SENSITIVE, goodCookie(), "?kind=video")).status).toBe(404);
  });
});

describe("contact messages and audit log screens", () => {
  it("lists messages by status including the reply contact (admin only)", async () => {
    const { messages: list } = await (await messages(req("/api/admin/messages", { cookie: goodCookie() }))).json();
    expect(list).toMatchObject([{ id: M_ID, kind: "takedown", replyContact: "me@example.com", complaintId: C_PUBLISHED }]);
    const closed = await (await messages(req("/api/admin/messages?status=closed", { cookie: goodCookie() }))).json();
    expect(closed.messages).toEqual([]);
    expect((await messages(req("/api/admin/messages?status=x", { cookie: goodCookie() }))).status).toBe(400);
  });

  it("changes a message status and writes an audit row", async () => {
    const res = await patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "closed" }, cookie: goodCookie() }), params(M_ID));
    expect(res.status).toBe(200);
    expect(fake.rows("contact_messages")[0].status).toBe("closed");
    expect(fake.rows("admin_audit_log")).toMatchObject([{ action: "message_status_changed", message_id: M_ID, details: { from: "new", to: "closed" } }]);
    const bad = await patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "deleted" }, cookie: goodCookie() }), params(M_ID));
    expect(bad.status).toBe(400);
  });

  it("shows the audit log, newest first (admin role only)", async () => {
    fake.rows("admin_users")[0].role = "admin"; // the audit log needs the admin role; moderators get 403 (see admin-api-security.test.ts)
    await moderate(req(`/api/admin/complaints/${C_PENDING}/moderate`, { method: "POST", body: { action: "approve" }, cookie: goodCookie() }), params(C_PENDING));
    const { entries } = await (await audit(req("/api/admin/audit", { cookie: goodCookie() }))).json();
    expect(entries).toMatchObject([{ action: "complaint_approved", adminEmail: "mod@example.com", complaintId: C_PENDING }]);
  });
});

describe("migration 0006", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0006_admin_moderation.sql"), "utf8");

  it("creates both tables with RLS on and no browser access", () => {
    expect(existsSync(join(process.cwd(), "supabase/migrations/0006_admin_moderation.sql"))).toBe(true);
    for (const table of ["admin_users", "admin_audit_log"]) {
      expect(sql).toContain(`create table if not exists public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on public.${table} from anon, authenticated`);
    }
    expect(sql).not.toMatch(/create policy/i);
  });

  it("stores only a password hash and ships no account", () => {
    expect(sql).toContain("password_hash text not null");
    expect(sql).not.toMatch(/insert into public\.admin_users/i);
  });
});

describe("real logout (server-side revoke)", () => {
  const issuedAt = (msAgo: number) =>
    createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string }, Date.now() - msAgo) as string;

  it("logout cancels the same cookie: the next admin call answers 401", async () => {
    const cookie = issuedAt(5000);
    expect((await session(req("/api/admin/session", { cookie }))).status).toBe(200);

    const out = await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie }));
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie") ?? "").toContain(`${ADMIN_COOKIE}=;`);
    expect(typeof fake.rows("admin_users")[0].sessions_valid_after).toBe("string");

    const after = await session(req("/api/admin/session", { cookie }));
    expect(after.status).toBe(401);
    expect((await after.json()).code).toBe("UNAUTHORIZED");
    expect((await queue(req("/api/admin/complaints", { cookie }))).status).toBe(401);
  });

  it("a cookie issued AFTER the logout works", async () => {
    const old = issuedAt(5000);
    await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie: old }));
    const fresh = createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string }, Date.now() + 5000) as string;
    expect((await session(req("/api/admin/session", { cookie: fresh }))).status).toBe(200);
    expect((await session(req("/api/admin/session", { cookie: old }))).status).toBe(401);
  });

  it("a new login after logout gives a working session", async () => {
    const old = issuedAt(5000);
    await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie: old }));
    // let the clock move on so the new cookie is clearly newer than the logout
    await new Promise((r) => setTimeout(r, 5));
    const res = await login(req("/api/admin/login", { method: "POST", body: { email: "mod@example.com", password: PASSWORD } }));
    expect(res.status).toBe(200);
    const value = /mek_admin=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] as string;
    expect((await session(req("/api/admin/session", { cookie: value }))).status).toBe(200);
  });

  it("works when the column does not exist yet (treated as epoch)", async () => {
    expect("sessions_valid_after" in fake.rows("admin_users")[0]).toBe(false);
    expect((await session(req("/api/admin/session", { cookie: goodCookie() }))).status).toBe(200);
    fake.rows("admin_users")[0].sessions_valid_after = null;
    expect((await session(req("/api/admin/session", { cookie: goodCookie() }))).status).toBe(200);
  });

  it("logout still answers 200 with no cookie or a broken cookie, and revokes nothing", async () => {
    const none = await logout(req("/api/admin/logout", { method: "POST", body: {} }));
    const broken = await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie: "garbage" }));
    const forged = await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie: `${ADMIN_ID}.${Date.now() + 1000}.${"0".repeat(64)}` }));
    for (const res of [none, broken, forged]) expect(res.status).toBe(200);
    expect("sessions_valid_after" in fake.rows("admin_users")[0]).toBe(false);
  });

  it("logout from another site is refused and revokes nothing", async () => {
    const cookie = issuedAt(5000);
    const res = await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie, origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect((await session(req("/api/admin/session", { cookie }))).status).toBe(200);
  });

  it("keeps the cookie and answers 503 when the revoke cannot be saved", async () => {
    const cookie = issuedAt(5000);
    fake.failNext("admin_users", "update", "boom");
    const res = await logout(req("/api/admin/logout", { method: "POST", body: {}, cookie }));
    expect(res.status).toBe(503);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await session(req("/api/admin/session", { cookie }))).status).toBe(200);
  });
});

describe("POST /api/admin/login (failure limits)", () => {
  const attempt = (email: string, ip: string, password = "bad-bad-bad") =>
    login(req("/api/admin/login", { method: "POST", body: { email, password }, ip }));
  const rowsWith = (prefix: string) => fake.rows("rate_limit_hits").filter((r) => String(r.bucket_key).startsWith(prefix));
  const emailHash = (email: string) => createHash("sha256").update(email).digest("hex");

  it("10 wrong attempts from IP A with the admin's e-mail do not stop a correct login from IP B", async () => {
    for (let i = 0; i < 10; i++) await attempt("mod@example.com", "198.51.100.1");
    const res = await attempt("mod@example.com", "198.51.100.2", PASSWORD);
    expect(res.status).toBe(200);
  });

  it("the 6th failed attempt from the same e-mail and IP gets 429, and only that IP is blocked", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await attempt("mod@example.com", "198.51.100.1")).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    // the right password is refused too from the blocked IP, but not from another one
    expect((await attempt("mod@example.com", "198.51.100.1", PASSWORD)).status).toBe(429);
    expect((await attempt("mod@example.com", "198.51.100.2", PASSWORD)).status).toBe(200);
    // a different e-mail from the blocked IP is a separate pair
    expect((await attempt("other@example.com", "198.51.100.1")).status).toBe(401);
  });

  it("a correct login does not consume the failure allowance", async () => {
    for (let i = 0; i < 4; i++) expect((await attempt("mod@example.com", "198.51.100.1")).status).toBe(401);
    for (let i = 0; i < 3; i++) expect((await attempt("mod@example.com", "198.51.100.1", PASSWORD)).status).toBe(200);
    expect(rowsWith("admin-login-fail:")).toHaveLength(4);
    expect((await attempt("mod@example.com", "198.51.100.1")).status).toBe(401); // the 5th failure still counts normally
    expect((await attempt("mod@example.com", "198.51.100.1")).status).toBe(429);
  });

  it("an unknown e-mail and a wrong password give the same answer, both count as failures and both burn a password check", async () => {
    vi.mocked(burnPasswordCheck).mockClear();
    const wrongPassword = await attempt("mod@example.com", "198.51.100.1");
    const unknownEmail = await attempt("ghost@example.com", "198.51.100.1");
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual(await unknownEmail.json());
    expect(rowsWith("admin-login-fail:")).toHaveLength(2);
    expect(rowsWith("admin-login-fail-email:")).toHaveLength(2);
    expect(vi.mocked(burnPasswordCheck)).toHaveBeenCalledTimes(1); // only the unknown e-mail
  });

  it("an unknown e-mail is limited the same way (6th attempt from one IP gets 429)", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await attempt("ghost@example.com", "198.51.100.1")).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it("counts a differently written e-mail (upper case, spaces) as the same account", async () => {
    for (let i = 0; i < 5; i++) await attempt(i % 2 ? " MOD@Example.com " : "mod@example.com", "198.51.100.1");
    expect((await attempt("Mod@EXAMPLE.com", "198.51.100.1")).status).toBe(429);
  });

  it("keeps the old per-IP limit: the 11th attempt from one IP gets 429, whatever e-mail it uses", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await attempt(`user${i}@example.com`, "198.51.100.1")).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses[10]).toBe(429);
  });

  const seedFailures = (n: number) =>
    fake.seed("rate_limit_hits", Array.from({ length: n }, () => ({ bucket_key: `admin-login-fail-email:${emailHash("mod@example.com")}`, created_at: new Date().toISOString() })));

  it("the wide safety net: 60 failed attempts in an hour for one e-mail block it from every IP, other e-mails are not affected", async () => {
    seedFailures(60);
    expect((await attempt("mod@example.com", "198.51.100.2", PASSWORD)).status).toBe(429);
    expect((await attempt("other@example.com", "198.51.100.2")).status).toBe(401);
  });

  it("59 failed attempts in an hour do not block the e-mail yet", async () => {
    seedFailures(59);
    expect((await attempt("mod@example.com", "198.51.100.1", PASSWORD)).status).toBe(200);
  });

  it("uses hashes as keys (no e-mail is stored)", async () => {
    await attempt("mod@example.com", "198.51.100.1");
    const all = fake.rows("rate_limit_hits").map((r) => JSON.stringify(r)).join("|");
    expect(all).toContain("admin-login-fail:");
    expect(all).not.toContain("example.com");
  });

  it("answers 503 when the limit cannot be checked (the IP check, the failure check or the failure record)", async () => {
    fake.failNext("rate_limit_hits", "select", "down");
    expect((await attempt("mod@example.com", "198.51.100.5")).status).toBe(503);

    // the 2nd read on rate_limit_hits is the failure peek (the 1st one is the per-IP count)
    let reads = 0;
    const originalConsume = fake.consumeFailure.bind(fake);
    fake.consumeFailure = (table, op) => (table === "rate_limit_hits" && op === "select" && ++reads === 2 ? "down" : originalConsume(table, op));
    expect((await attempt("mod@example.com", "198.51.100.6", PASSWORD)).status).toBe(503);

    // the 2nd write is the record of a failed attempt: fail closed, never a silent 401
    fake.consumeFailure = originalConsume;
    let writes = 0;
    fake.consumeFailure = (table, op) => (table === "rate_limit_hits" && op === "insert" && ++writes === 2 ? "down" : originalConsume(table, op));
    expect((await attempt("mod@example.com", "198.51.100.7")).status).toBe(503);
  });
});
