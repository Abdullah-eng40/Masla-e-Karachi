import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { hashTrackingCode } from "@/lib/tracking-code";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { POST as trackPost } from "@/app/api/track/route";
import { POST as contactPost } from "@/app/api/contact/route";

const CODE = "MEK-AB3K-7Q";
const original = { ...process.env };
let fake: FakeSupabase;

beforeEach(() => {
  fake = new FakeSupabase().seed("complaints", [
    {
      id: "c1",
      category: "garbage",
      status: "published",
      area_name: "Block 5",
      town_name: "Gulshan",
      is_sensitive: false,
      created_at: "2026-09-01T00:00:00Z",
      updated_at: "2026-09-02T00:00:00Z",
      tracking_code_hash: hashTrackingCode(CODE),
      authority: null,
    },
  ]);
  state.fake = fake;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...original };
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const track = (body: unknown, ip = "203.0.113.70") =>
  trackPost(
    new NextRequest("http://localhost/api/track", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-forwarded-for": ip },
    })
  );

const contact = (body: unknown, ip = "203.0.113.80") =>
  contactPost(
    new NextRequest("http://localhost/api/contact", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-forwarded-for": ip },
    })
  );

const validContact = { kind: "general", message: "This is a long enough message.", turnstileToken: "tok" };

describe("POST /api/track error shape", () => {
  it("returns { ok: false, code, error } for a bad code format", async () => {
    const res = await track({ code: "nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, code: "INVALID_CODE", error: "Invalid tracking code format." });
  });

  it("returns NOT_FOUND for an unknown code", async () => {
    const res = await track({ code: "MEK-AAAA-22" });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("returns RATE_LIMITED after 20 lookups per hour", async () => {
    for (let i = 0; i < 20; i++) await track({ code: "MEK-AAAA-22" }, "198.51.100.77");
    const res = await track({ code: "MEK-AAAA-22" }, "198.51.100.77");
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("still returns the complaint on success, now with ok: true", async () => {
    const res = await track({ code: CODE });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.complaint).toMatchObject({ id: "c1", status: "published" });
  });
});

describe("POST /api/contact", () => {
  it("uses UPPER_CASE codes in the common error shape", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.TURNSTILE_SECRET_KEY;
    const res = await contact({ ...validContact, kind: "bogus" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, code: "INVALID_KIND" });
  });

  it("refuses a bad Turnstile token with 403 CAPTCHA_FAILED and stores nothing", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })));
    const res = await contact(validContact);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ ok: false, code: "CAPTCHA_FAILED" });
    expect(fake.rows("contact_messages")).toHaveLength(0);
  });

  it("refuses a missing token when a secret key is set", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const { turnstileToken: _omit, ...withoutToken } = validContact;
    void _omit;
    const res = await contact(withoutToken);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "CAPTCHA_FAILED" });
  });

  it("fails closed with 503 CAPTCHA_UNAVAILABLE in production without a secret key", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    vi.stubEnv("NODE_ENV", "production");
    const res = await contact(validContact);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, code: "CAPTCHA_UNAVAILABLE" });
    expect(fake.rows("contact_messages")).toHaveLength(0);
  });

  it("fails closed with 503 when Cloudflare cannot be reached", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network"); }));
    const res = await contact(validContact);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "CAPTCHA_UNAVAILABLE" });
  });

  it("stores the message when Turnstile accepts the token", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) })));
    const res = await contact(validContact);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fake.rows("contact_messages")).toHaveLength(1);
  });

  it("still swallows honeypot posts without storing anything", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const res = await contact({ ...validContact, website: "http://spam.example" });
    expect(await res.json()).toEqual({ ok: true });
    expect(fake.rows("contact_messages")).toHaveLength(0);
  });
});
