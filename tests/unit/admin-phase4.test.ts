// Final touch, phase 4: admin sign-in hardening (strict cookie format, no-store answers, login body limit, Sec-Fetch-Site).
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { ADMIN_COOKIE, SESSION_MAX_AGE_S, createSessionToken, hashPassword, isSameOrigin } from "@/lib/admin-auth";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { POST as login } from "@/app/api/admin/login/route";
import { GET as session } from "@/app/api/admin/session/route";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const PASSWORD = "correct horse battery";
const HOST = "localhost";
let adminRow: Record<string, unknown>;

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = "test-secret-test-secret-test-secret-123";
  adminRow = { id: ADMIN_ID, email: "mod@example.com", role: "moderator", is_active: true, password_hash: hashPassword(PASSWORD) };
  state.fake = new FakeSupabase().seed("admin_users", [adminRow]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function req(url: string, opts: { method?: string; raw?: string; cookie?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { host: HOST, origin: `http://${HOST}`, "x-forwarded-for": "203.0.113.9", ...opts.headers };
  if (opts.cookie) headers.cookie = `${ADMIN_COOKIE}=${opts.cookie}`;
  return new NextRequest(`http://${HOST}${url}`, { method: opts.method ?? "GET", headers, body: opts.raw });
}
const token = (now?: number) => createSessionToken({ id: ADMIN_ID, password_hash: adminRow.password_hash as string }, now) as string;
const status = async (cookie: string) => (await session(req("/api/admin/session", { cookie }))).status;

describe("session cookie format is strict", () => {
  it("still accepts a normal cookie", async () => {
    expect(await status(token())).toBe(200);
  });

  it("refuses the same expiry written in another form (hex, decimal point, exponent, sign, padding)", async () => {
    const [id, exp, sig] = token().split(".");
    const n = Number(exp);
    for (const alt of [`0x${n.toString(16)}`, `${exp}.0`, `${exp}e0`, ` ${exp}`, `+${exp}`, `0${exp}`]) {
      expect(await status(`${id}.${alt}.${sig}`)).toBe(401);
    }
  });

  it("refuses an id that is not a real UUID, extra parts and very long values", async () => {
    const [id, exp, sig] = token().split(".");
    expect(await status(`${id.replace(/-/g, "a").slice(0, 36)}.${exp}.${sig}`)).toBe(401);
    expect(await status(`${id}.${exp}.${sig}.x`)).toBe(401);
    expect(await status("a".repeat(5000))).toBe(401);
  });

  it("refuses an expiry further ahead than a cookie we could ever have issued", async () => {
    const far = Date.now() + 2 * SESSION_MAX_AGE_S * 1000;
    expect(await status(token(far - SESSION_MAX_AGE_S * 1000 + 1000))).toBe(401);
    // just inside the allowance is fine
    expect(await status(token(Date.now() + 60 * 1000))).toBe(200);
  });
});

describe("answers are never cached", () => {
  it("session: ok, 401 and 503 all say no-store", async () => {
    expect((await session(req("/api/admin/session", { cookie: token() }))).headers.get("cache-control")).toBe("no-store");
    expect((await session(req("/api/admin/session"))).headers.get("cache-control")).toBe("no-store");
    delete process.env.ADMIN_SESSION_SECRET;
    expect((await session(req("/api/admin/session", { cookie: token() }))).headers.get("cache-control")).toBe("no-store");
  });

  it("login: success, wrong password and cross-site refusal all say no-store", async () => {
    const post = (body: unknown, headers?: Record<string, string>) =>
      login(req("/api/admin/login", { method: "POST", raw: JSON.stringify(body), headers }));
    expect((await post({ email: "mod@example.com", password: PASSWORD })).headers.get("cache-control")).toBe("no-store");
    expect((await post({ email: "mod@example.com", password: "nope-nope-nope" })).headers.get("cache-control")).toBe("no-store");
    expect((await post({ email: "mod@example.com", password: PASSWORD }, { origin: "https://evil.example" })).headers.get("cache-control")).toBe("no-store");
  });
});

describe("login body limit", () => {
  const post = (raw: string, headers?: Record<string, string>) => login(req("/api/admin/login", { method: "POST", raw, headers }));

  it("answers 413 for a body over 2 KB, also when no length is announced", async () => {
    const big = JSON.stringify({ email: "mod@example.com", password: "x".repeat(5000) });
    const res = await post(big);
    expect(res.status).toBe(413);
    expect((await res.json()).ok).toBe(false);
    expect((await post("{}", { "content-length": "999999" })).status).toBe(413);
  });

  it("answers 400 for broken JSON, an array, a string or a number body", async () => {
    for (const raw of ["{not json", "[]", '"text"', "123", "null", ""]) {
      expect((await post(raw)).status).toBe(400);
    }
  });

  it("still signs in with a normal body", async () => {
    expect((await post(JSON.stringify({ email: "mod@example.com", password: PASSWORD }))).status).toBe(200);
  });
});

describe("isSameOrigin and Sec-Fetch-Site", () => {
  const make = (headers: Record<string, string>) => new NextRequest(`http://${HOST}/x`, { method: "POST", headers: { host: HOST, ...headers } });

  it("accepts our own origin with or without Sec-Fetch-Site: same-origin", () => {
    expect(isSameOrigin(make({ origin: `http://${HOST}` }))).toBe(true);
    expect(isSameOrigin(make({ origin: `http://${HOST}`, "sec-fetch-site": "same-origin" }))).toBe(true);
  });

  it("refuses cross-site, same-site and none, even when Origin looks right", () => {
    for (const site of ["cross-site", "same-site", "none"]) {
      expect(isSameOrigin(make({ origin: `http://${HOST}`, "sec-fetch-site": site }))).toBe(false);
    }
  });

  it("refuses a missing, foreign or opaque Origin", () => {
    expect(isSameOrigin(make({}))).toBe(false);
    expect(isSameOrigin(make({ origin: "https://evil.example" }))).toBe(false);
    expect(isSameOrigin(make({ origin: "null" }))).toBe(false);
  });
});
