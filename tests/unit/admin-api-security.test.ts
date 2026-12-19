// Security review 1/4 (docs/security/SEC-1-admin.md): extra tests for the admin API routes.
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { ADMIN_COOKIE, createSessionToken, hashPassword } from "@/lib/admin-auth";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { GET as queue } from "@/app/api/admin/complaints/route";
import { POST as moderate } from "@/app/api/admin/complaints/[id]/moderate/route";
import { GET as media } from "@/app/api/admin/complaints/[id]/media/route";
import { PATCH as patchMessage } from "@/app/api/admin/messages/[id]/route";
import { GET as audit } from "@/app/api/admin/audit/route";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const C_PENDING = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const C_SENSITIVE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C_PUBLISHED = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const C_REJECTED = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const M_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

let fake: FakeSupabase;
let adminRow: Record<string, unknown>;
const signedUrls: string[] = [];

function install(f: FakeSupabase) {
  Object.assign(f, {
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => {
          signedUrls.push(path);
          return { data: { signedUrl: `https://fake.supabase.co/signed/${path}?token=t` }, error: null };
        },
      }),
    },
  });
  state.fake = f;
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = "test-secret-test-secret-test-secret-123";
  signedUrls.length = 0;
  adminRow = { id: ADMIN_ID, email: "mod@example.com", role: "moderator", is_active: true, password_hash: hashPassword("pw-pw-pw-pw") };
  fake = new FakeSupabase()
    .seed("admin_users", [adminRow])
    .seed("complaints", [
      { id: C_PENDING, category: "garbage", description: "Rubbish", area_name: "Block 5", town_name: "Gulshan", latitude: 24.9, longitude: 67.1,
        status: "pending_review", is_sensitive: false, photo_url: "https://fake.supabase.co/storage/v1/object/public/complaint-media/reports/a.jpg",
        video_url: null, created_at: "2026-09-01T00:00:00Z", authority: null },
      { id: C_SENSITIVE, category: "sensitive_activity", description: "Secret", area_name: "Exact street", town_name: "Karachi", latitude: 24.8, longitude: 67.0,
        status: "pending_review", is_sensitive: true, photo_url: `private:reports/${C_SENSITIVE}.jpg`, video_url: null,
        created_at: "2026-09-02T00:00:00Z", authority: null },
      { id: C_PUBLISHED, category: "garbage", description: "Old", area_name: "Block 1", town_name: "Gulshan", latitude: 24.9, longitude: 67.1,
        status: "published", is_sensitive: false, photo_url: null, video_url: null, created_at: "2026-08-01T00:00:00Z", authority: null },
      { id: C_REJECTED, category: "garbage", description: "Spam", area_name: "Block 2", town_name: "Gulshan", latitude: 24.9, longitude: 67.1,
        status: "rejected", is_sensitive: false, photo_url: null, video_url: null, created_at: "2026-08-02T00:00:00Z", authority: null },
    ])
    .seed("contact_messages", [
      { id: M_ID, kind: "contact", message: "Hello", complaint_ref: null, complaint_id: null, reply_contact: null, status: "new", created_at: "2026-09-03T00:00:00Z" },
    ]);
  install(fake);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const HOST = "localhost";
function req(url: string, opts: { method?: string; body?: unknown } = {}) {
  return new NextRequest(`http://${HOST}${url}`, {
    method: opts.method ?? "GET",
    headers: {
      host: HOST,
      origin: `http://${HOST}`,
      cookie: `${ADMIN_COOKIE}=${createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string })}`,
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const decide = (id: string, body: unknown) => moderate(req(`/api/admin/complaints/${id}/moderate`, { method: "POST", body }), params(id));
const view = (id: string, query = "") => media(req(`/api/admin/complaints/${id}/media${query}`), params(id));
const complaint = (id: string) => fake.rows("complaints").find((c) => c.id === id)!;
const auditActions = () => fake.rows("admin_audit_log").map((r) => r.action);

describe("admin responses are never cached", () => {
  it("queue (ok and error), moderate and media answer with Cache-Control: no-store", async () => {
    expect((await queue(req("/api/admin/complaints"))).headers.get("cache-control")).toBe("no-store");
    expect((await queue(req("/api/admin/complaints?status=nope"))).headers.get("cache-control")).toBe("no-store");
    expect((await decide(C_PENDING, { action: "approve" })).headers.get("cache-control")).toBe("no-store");
    expect((await decide(C_PENDING, { action: "approve" })).headers.get("cache-control")).toBe("no-store"); // 409
    expect((await view(C_PENDING)).headers.get("cache-control")).toBe("no-store"); // public URL branch
    expect((await view(C_PUBLISHED)).headers.get("cache-control")).toBe("no-store"); // 404
  });

  it("message status change (ok and error) answers with no-store", async () => {
    const ok = await patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "closed" } }), params(M_ID));
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const bad = await patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "x" } }), params(M_ID));
    expect(bad.headers.get("cache-control")).toBe("no-store");
  });
});

describe("moderate: status rules", () => {
  it("a rejected complaint cannot be approved, rejected again or merged, and nothing is audited", async () => {
    for (const body of [{ action: "approve" }, { action: "reject", note: "again" }, { action: "duplicate", duplicateOf: C_PUBLISHED }]) {
      expect((await decide(C_REJECTED, body)).status).toBe(409);
    }
    expect(complaint(C_REJECTED)).toMatchObject({ status: "rejected" });
    expect(complaint(C_REJECTED).is_duplicate_of).toBeUndefined();
    expect(auditActions()).toEqual([]);
  });

  it("a merged duplicate cannot be approved afterwards", async () => {
    expect((await decide(C_PENDING, { action: "duplicate", duplicateOf: C_PUBLISHED })).status).toBe(200);
    expect((await decide(C_PENDING, { action: "approve" })).status).toBe(409);
    expect(complaint(C_PENDING)).toMatchObject({ status: "rejected", is_duplicate_of: C_PUBLISHED });
    expect(auditActions()).toEqual(["complaint_marked_duplicate"]);
  });

  it("a duplicate cannot point at a rejected complaint (no dead end, no loop)", async () => {
    const res = await decide(C_PENDING, { action: "duplicate", duplicateOf: C_REJECTED });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_DUPLICATE");
    expect(complaint(C_PENDING).status).toBe("pending_review");
    expect(fake.rows("admin_audit_log")).toEqual([]);
    expect(fake.rows("status_updates")).toEqual([]);
  });
});

describe("media: input and stored path checks", () => {
  it("rejects an unknown kind and still accepts photo, video and no kind", async () => {
    const bad = await view(C_SENSITIVE, "?kind=document");
    expect(bad.status).toBe(400);
    expect((await bad.json()).code).toBe("INVALID_KIND");
    expect(fake.rows("admin_audit_log")).toEqual([]);

    expect((await view(C_SENSITIVE)).status).toBe(200);
    expect((await view(C_SENSITIVE, "?kind=photo")).status).toBe(200);
    expect((await view(C_SENSITIVE, "?kind=video")).status).toBe(404); // no video stored
  });

  it("never signs a stored path that is absolute, has .. or odd characters (and writes no audit row)", async () => {
    for (const path of ["/etc/passwd", "reports/../other/x.jpg", "reports//x.jpg", "reports\\x.jpg", "reports/x\u0000.jpg", "x".repeat(501)]) {
      complaint(C_SENSITIVE).photo_url = `private:${path}`;
      const res = await view(C_SENSITIVE);
      expect(res.status).toBe(404);
    }
    complaint(C_SENSITIVE).photo_url = "private:";
    expect((await view(C_SENSITIVE)).status).toBe(404);
    expect(signedUrls).toEqual([]);
    expect(fake.rows("admin_audit_log")).toEqual([]);
  });

  it("does not leak the storage path of a sensitive file in the queue", async () => {
    const text = await (await queue(req("/api/admin/complaints"))).text();
    expect(text).not.toContain("private:");
    expect(text).not.toContain("photo_hash");
  });
});

describe("messages: compare-and-set", () => {
  const patch = (status: string) => patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status } }), params(M_ID));

  it("answers 409 and writes nothing when someone else changed the message in between", async () => {
    const realFrom = fake.from.bind(fake);
    vi.spyOn(fake, "from").mockImplementation((table: string) => {
      const query = realFrom(table);
      if (table === "contact_messages") {
        const realUpdate = query.update.bind(query);
        // The other moderator wins the race right before our update runs.
        query.update = (values) => {
          fake.rows("contact_messages")[0].status = "in_review";
          return realUpdate(values);
        };
      }
      return query;
    });

    const res = await patch("closed");
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("CONFLICT");
    expect(fake.rows("contact_messages")[0].status).toBe("in_review");
    expect(fake.rows("admin_audit_log")).toEqual([]);
  });

  it("still works normally and records the true from/to", async () => {
    expect((await patch("in_review")).status).toBe(200);
    expect((await patch("closed")).status).toBe(200);
    expect(fake.rows("admin_audit_log").map((r) => r.details)).toEqual([
      { from: "new", to: "in_review" },
      { from: "in_review", to: "closed" },
    ]);
  });
});

describe("roles: moderator and admin are different", () => {
  const asAdmin = () => {
    fake.rows("admin_users")[0].role = "admin";
  };

  it("a moderator gets 403 FORBIDDEN_ROLE on the audit log and no entries leak", async () => {
    const res = await audit(req("/api/admin/audit"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "Your account is not allowed to do this.", code: "FORBIDDEN_ROLE" });
  });

  it("an admin can read the audit log", async () => {
    asAdmin();
    const res = await audit(req("/api/admin/audit"));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });

  it("an unknown role value is refused on the audit log (fails closed)", async () => {
    fake.rows("admin_users")[0].role = "superuser";
    expect((await audit(req("/api/admin/audit"))).status).toBe(403);
  });

  it("without a session the audit log still answers 401, not 403", async () => {
    const noCookie = new NextRequest(`http://${HOST}/api/admin/audit`, { headers: { host: HOST } });
    expect((await audit(noCookie)).status).toBe(401);
  });

  it("a moderator can still do the normal work: queue, moderate, view sensitive media, messages", async () => {
    expect((await queue(req("/api/admin/complaints"))).status).toBe(200);
    expect((await decide(C_PENDING, { action: "approve" })).status).toBe(200);
    expect((await view(C_SENSITIVE)).status).toBe(200);
    const msg = await patchMessage(req(`/api/admin/messages/${M_ID}`, { method: "PATCH", body: { status: "closed" } }), params(M_ID));
    expect(msg.status).toBe(200);
  });
});
