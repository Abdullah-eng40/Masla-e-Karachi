import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { ADMIN_COOKIE, createSessionToken, hashPassword } from "@/lib/admin-auth";
import { hashHelperToken } from "@/lib/helper-token";
import { hashDistance, processMedia } from "@/lib/image";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));
const geocode = vi.hoisted(() => ({ reverseGeocode: vi.fn() }));
vi.mock("@/lib/geocode", () => geocode);
const turnstile = vi.hoisted(() => ({ verifyTurnstile: vi.fn() }));
vi.mock("@/lib/turnstile", () => turnstile);

import { POST as report } from "@/app/api/complaints/route";
import { PATCH } from "@/app/api/complaints/[id]/route";
import { GET as queue } from "@/app/api/admin/complaints/route";

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

/** A picture with detail (so its fingerprint is not "flat"). `invert` makes a clearly different picture. */
async function pattern(opts: { gps?: boolean; invert?: boolean; ai?: boolean } = {}) {
  const width = 160;
  const height = 120;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = Math.round(((x + y) / (width + height)) * 255);
      if (x > width * 0.55 && y < height * 0.45) v = 255;
      if (opts.invert) v = 255 - v;
      const i = (y * width + x) * 3;
      raw[i] = raw[i + 1] = raw[i + 2] = v;
    }
  }
  const exif: Record<string, Record<string, string>> = {};
  if (opts.gps) {
    // 24.92 N, 67.09 E (the pin used below)
    exif.IFD3 = { GPSLatitudeRef: "N", GPSLatitude: "24/1 55/1 12/1", GPSLongitudeRef: "E", GPSLongitude: "67/1 5/1 24/1" };
  }
  if (opts.ai) exif.IFD0 = { Software: "Midjourney v6" };
  const image = sharp(raw, { raw: { width, height, channels: 3 } }).jpeg();
  return Object.keys(exif).length > 0 ? image.withExif(exif).toBuffer() : image.toBuffer();
}

beforeEach(() => {
  fake = new FakeSupabase().seed("authorities", [{ id: "kwsc-id", short_name: "KWSC", categories: ["gutter_sewerage"] }]);
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  geocode.reverseGeocode.mockReset().mockResolvedValue({ area: "Gulshan-e-Iqbal", town: "Gulshan Town" });
  turnstile.verifyTurnstile.mockReset().mockResolvedValue("ok");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function sendReport(photo: Buffer) {
  const form = new FormData();
  form.append("category", "gutter_sewerage");
  form.append("lat", "24.92");
  form.append("lng", "67.09");
  form.append("details", "The manhole cover is missing on the corner.");
  form.append("photo", new File([new Uint8Array(photo)], "p.jpg", { type: "image/jpeg" }));
  form.append("turnstileToken", "token");
  const res = await report(new NextRequest("http://localhost/api/complaints", { method: "POST", body: form, headers: { "x-forwarded-for": freshIp() } }));
  return res;
}

describe("report: photo checks are saved as hints", () => {
  it("saves the hash, a 'close to the pin' yes and no AI flag, and accepts the photo", async () => {
    const res = await sendReport(await pattern({ gps: true }));
    expect(res.status).toBe(201);
    const row = fake.rows("complaints")[0];
    expect(row.photo_hash).toMatch(/^[0-9a-f]{16}$/);
    expect(row.photo_gps_match).toBe(true);
    expect(row.photo_ai_flag).toBe(false);
  });

  it("a photo without GPS is saved with 'unknown' (null), never refused", async () => {
    expect((await sendReport(await pattern())).status).toBe(201);
    expect(fake.rows("complaints")[0].photo_gps_match).toBeNull();
  });

  it("flags an AI file but still accepts it", async () => {
    expect((await sendReport(await pattern({ ai: true }))).status).toBe(201);
    expect(fake.rows("complaints")[0].photo_ai_flag).toBe(true);
  });

  it("never stores the real GPS position on the complaint row", async () => {
    await sendReport(await pattern({ gps: true }));
    const text = JSON.stringify(fake.rows("complaints")[0]);
    expect(text).not.toContain("24.9200"); // the pin is stored as latitude/longitude; the photo's own GPS is not
    const row = fake.rows("complaints")[0];
    expect(Object.keys(row).filter((k) => k.startsWith("photo_")).sort()).toEqual(["photo_ai_flag", "photo_gps_match", "photo_hash", "photo_url"]);
  });
});

/* ------------------------------------------------------------------ admin queue */

describe("admin queue: photo hints", () => {
  const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
  const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const base = {
    category: "garbage", description: "x", area_name: "A", town_name: "T", latitude: 24.9, longitude: 67.1,
    is_sensitive: false, photo_url: null, video_url: null, authority: null,
  };

  async function load() {
    process.env.ADMIN_SESSION_SECRET = "test-secret-test-secret-test-secret-123";
    const passwordHash = hashPassword("pw-pw-pw-pw-pw");
    fake.seed("admin_users", [{ id: ADMIN_ID, email: "mod@example.com", role: "moderator", is_active: true, password_hash: passwordHash }]);
    const token = createSessionToken({ id: ADMIN_ID, password_hash: passwordHash });
    const res = await queue(
      new NextRequest("http://localhost/api/admin/complaints?status=pending_review", {
        headers: { host: "localhost", cookie: `${ADMIN_COOKIE}=${token}`, "x-forwarded-for": "203.0.113.9" },
      })
    );
    return { res, body: (await res.json()) as { ok: boolean; complaints: { id: string; photoCheck: { reused: boolean; gpsMatch: boolean | null; aiFlag: boolean } }[] } };
  }

  it("marks a photo whose fingerprint was used by another complaint, a far GPS and an AI flag", async () => {
    fake.seed("complaints", [
      { ...base, id: A, status: "pending_review", created_at: "2026-09-01T00:00:00Z", photo_hash: "f0f0f0f0aaaa5555", photo_gps_match: false, photo_ai_flag: true },
      { ...base, id: B, status: "published", created_at: "2026-08-01T00:00:00Z", photo_hash: "f0f0f0f0aaaa5555", photo_gps_match: true, photo_ai_flag: false },
      { ...base, id: C, status: "pending_review", created_at: "2026-09-02T00:00:00Z", photo_hash: "0123456789abcdef", photo_gps_match: null, photo_ai_flag: false },
    ]);
    const { res, body } = await load();
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(body.complaints.map((c) => [c.id, c.photoCheck]));
    expect(byId[A]).toEqual({ reused: true, gpsMatch: false, aiFlag: true });
    expect(byId[C]).toEqual({ reused: false, gpsMatch: null, aiFlag: false });
  });

  it("does not treat flat (one colour) photos as the same picture, and never sends the raw hash", async () => {
    fake.seed("complaints", [
      { ...base, id: A, status: "pending_review", created_at: "2026-09-01T00:00:00Z", photo_hash: "0000000000000000", photo_gps_match: null, photo_ai_flag: false },
      { ...base, id: B, status: "published", created_at: "2026-08-01T00:00:00Z", photo_hash: "0000000000000000", photo_gps_match: null, photo_ai_flag: false },
    ]);
    const { body } = await load();
    expect(body.complaints[0].photoCheck.reused).toBe(false);
    expect(JSON.stringify(body)).not.toContain("photo_hash");
    expect(JSON.stringify(body)).not.toContain("0000000000000000");
  });
});

/* ------------------------------------------------------------------ after photo */

describe("after photo: hints for moderators, never a block", () => {
  const ID = "dddddddd-0000-4000-8000-000000000001";
  const OTHER = "dddddddd-0000-4000-8000-000000000002";
  const H1 = "11111111-0000-4000-8000-000000000001";
  const TOKEN = "mek_help_photo_token";
  const PHOTO = `citizen_fix_after_photo/${ID}-11111111-1111-4111-8111-111111111111.jpg`;

  beforeEach(() => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })));
    fake.seed("complaints", [
      { id: ID, status: "published", verification_round: 0, is_sensitive: false, solved_by_helper_id: null, photo_hash: null },
    ]);
    installSimilarHashFunction();
  });

  /** Acts like migration 0016 in the database: compares the hash with ALL complaint rows and returns only ids. */
  function installSimilarHashFunction() {
    const original = fake.rpc.bind(fake);
    fake.rpc = ((name: string, args: unknown) => {
      // A test can fix the answer by hand with fake.rpcResults (the fake handles that itself).
      if (name !== "find_similar_photo_hashes" || fake.rpcResults[name] !== undefined) return original(name, args);
      fake.rpcCalls.push({ name, args });
      const a = args as { p_hash: string; p_max_distance: number; p_exclude: string | null };
      const data = fake
        .rows("complaints")
        .filter((r) => r.id !== a.p_exclude && typeof r.photo_hash === "string" && (hashDistance(a.p_hash, r.photo_hash) ?? 99) <= a.p_max_distance)
        .map((r) => ({ id: r.id }));
      return Promise.resolve({ data, error: null });
    }) as typeof fake.rpc;
  }

  /** The database function is missing (migration 0016 not run yet) or broken. */
  function breakSimilarHashFunction(how: "error" | "throw") {
    fake.rpc = ((name: string, args: unknown) => {
      fake.rpcCalls.push({ name, args });
      if (how === "throw") return Promise.reject(new Error("network down"));
      return Promise.resolve({ data: null, error: { message: "function public.find_similar_photo_hashes does not exist" } });
    }) as typeof fake.rpc;
  }

  async function storedPhotoHash() {
    const stored = (await processMedia(new File([new Uint8Array(await pattern())], "a.jpg", { type: "image/jpeg" }))).buffer;
    const hash = (await processMedia(new File([new Uint8Array(stored)], "a.jpg", { type: "image/jpeg" }))).checks?.hash as string;
    fake.files.push({ bucket: "complaint-media", path: PHOTO, content: stored });
    return hash;
  }

  function fix(token: string | null) {
    return PATCH(
      new NextRequest(`http://localhost/api/complaints/${ID}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "citizen_mark_fixed", afterPhotoPath: PHOTO, turnstileToken: "good" }),
        headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), ...(token ? { "x-helper-token": token } : {}) },
      }),
      { params: Promise.resolve({ id: ID }) }
    );
  }

  const alerts = () => fake.rows("contact_messages");

  it("tells the moderators when the after photo looks like another complaint's photo, and the fix still goes through", async () => {
    const jpeg = await pattern();
    const stored = (await processMedia(new File([new Uint8Array(jpeg)], "a.jpg", { type: "image/jpeg" }))).buffer;
    const hash = (await processMedia(new File([new Uint8Array(stored)], "a.jpg", { type: "image/jpeg" }))).checks?.hash;
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: hash }]);
    fake.files.push({ bucket: "complaint-media", path: PHOTO, content: stored });

    const res = await fix(null);
    expect(res.status).toBe(200);
    expect(fake.rows("complaints")[0].status).toBe("citizen_fix_pending_verification");
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toMatchObject({ kind: "false_complaint", complaint_id: ID });
    expect(String(alerts()[0].message)).toContain("another complaint");
  });

  it("asks the database function (migration 0016) with the hash, the distance and this complaint's id", async () => {
    const hash = await storedPhotoHash();
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: hash }]);
    expect((await fix(null)).status).toBe(200);
    expect(fake.rpcCalls.filter((c) => c.name === "find_similar_photo_hashes")).toEqual([
      { name: "find_similar_photo_hashes", args: { p_hash: hash, p_max_distance: 2, p_exclude: ID } },
    ]);
  });

  it("with the function there is no scan of the newest 2000 complaints: its answer decides", async () => {
    const hash = await storedPhotoHash();
    // The table has a matching row, but the function says there is none: no alert means the rows were not scanned.
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: hash }]);
    fake.rpcResults.find_similar_photo_hashes = [];
    expect((await fix(null)).status).toBe(200);
    expect(alerts()).toHaveLength(0);
  });

  it("uses the function's answer even when the match is not among the newest rows", async () => {
    await storedPhotoHash();
    fake.rpcResults.find_similar_photo_hashes = [{ id: OTHER }];
    expect((await fix(null)).status).toBe(200);
    expect(String(alerts()[0]?.message)).toContain("another complaint");
  });

  it.each(["error", "throw"] as const)("falls back to the old scan when the function is missing or fails (%s); the fix still goes through", async (how) => {
    const hash = await storedPhotoHash();
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: hash }]);
    breakSimilarHashFunction(how);
    const res = await fix(null);
    expect(res.status).toBe(200);
    expect(fake.rows("complaints")[0].status).toBe("citizen_fix_pending_verification");
    expect(alerts()).toHaveLength(1);
    expect(String(alerts()[0].message)).toContain("another complaint");
  });

  it("the fallback scan makes no alert for a different picture", async () => {
    await storedPhotoHash();
    const other = (await processMedia(new File([new Uint8Array(await pattern({ invert: true }))], "a.jpg", { type: "image/jpeg" }))).checks?.hash;
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: other }]);
    breakSimilarHashFunction("error");
    expect((await fix(null)).status).toBe(200);
    expect(alerts()).toHaveLength(0);
  });

  it("still tells the moderators when the after photo is the same as this complaint's own before photo", async () => {
    const hash = await storedPhotoHash();
    fake.rows("complaints")[0].photo_hash = hash;
    expect((await fix(null)).status).toBe(200);
    expect(alerts()).toHaveLength(1);
    expect(String(alerts()[0].message)).toContain("before photo of this complaint");
    expect(String(alerts()[0].message)).not.toContain("another complaint");
  });

  it("makes no alert for a different picture", async () => {
    const stored = await pattern();
    const other = (await processMedia(new File([new Uint8Array(await pattern({ invert: true }))], "a.jpg", { type: "image/jpeg" }))).checks?.hash;
    fake.seed("complaints", [{ id: OTHER, status: "published", is_sensitive: false, photo_hash: other }]);
    fake.files.push({ bucket: "complaint-media", path: PHOTO, content: stored });
    expect((await fix(null)).status).toBe(200);
    expect(alerts()).toHaveLength(0);
  });

  it("asks a moderator to look at the first fixes of a new helper", async () => {
    fake.seed("helper_profiles", [{ id: H1, slug: "new-ngo", name_en: "New NGO", name_ur: "نئی", helper_type: "ngo", is_verified: true, is_active: true }]);
    fake.seed("helper_credentials", [{ id: "k1", helper_id: H1, label: "n", token_hash: hashHelperToken(TOKEN), is_active: true }]);
    fake.files.push({ bucket: "complaint-media", path: PHOTO });

    expect((await fix(TOKEN)).status).toBe(200);
    expect(alerts()).toHaveLength(1);
    expect(String(alerts()[0].message)).toContain("New helper");
  });

  it("an experienced helper (3 settled fixes) causes no alert", async () => {
    fake.seed("helper_profiles", [{ id: H1, slug: "old-ngo", name_en: "Old NGO", name_ur: "پرانی", helper_type: "ngo", is_verified: true, is_active: true }]);
    fake.seed("helper_credentials", [{ id: "k1", helper_id: H1, label: "n", token_hash: hashHelperToken(TOKEN), is_active: true }]);
    fake.seed("helper_claims", [1, 2, 3].map((n) => ({ id: `done-${n}`, complaint_id: OTHER, helper_id: H1, status: "completed", closed_at: null })));
    fake.files.push({ bucket: "complaint-media", path: PHOTO });
    expect((await fix(TOKEN)).status).toBe(200);
    expect(alerts()).toHaveLength(0);
  });

  it("a problem while checking never stops the fix", async () => {
    fake.files.push({ bucket: "complaint-media", path: PHOTO, content: Buffer.from("not an image") });
    fake.failNext("contact_messages", "insert");
    fake.seed("helper_profiles", [{ id: H1, slug: "new-ngo", name_en: "New NGO", name_ur: "نئی", helper_type: "ngo", is_verified: true, is_active: true }]);
    fake.seed("helper_credentials", [{ id: "k1", helper_id: H1, label: "n", token_hash: hashHelperToken(TOKEN), is_active: true }]);
    const res = await fix(TOKEN);
    expect(res.status).toBe(200);
    expect(fake.rows("complaints")[0].status).toBe("citizen_fix_pending_verification");
  });
});

describe("migration 0016 (photo fingerprint search)", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0016_photo_hash_search.sql"), "utf8");
  const sig = "public.find_similar_photo_hashes(text, integer, uuid)";

  it("creates the function, compares 64-bit hashes with bit_count and excludes the given complaint", () => {
    expect(sql).toContain(`create or replace function ${sig.replace("(text, integer, uuid)", "(")}`.replace("(\n", "("));
    expect(sql).toContain("bit_count(('x' || c.photo_hash)::bit(64) # ('x' || p_hash)::bit(64)) <= p_max_distance");
    expect(sql).toContain("c.id <> p_exclude");
    expect(sql).toContain("search_path = public, pg_temp");
  });

  it("is server only: revoked from public, anon and authenticated, granted to service_role", () => {
    expect(sql).toContain(`revoke all on function ${sig} from public`);
    expect(sql).toContain(`revoke all on function ${sig} from anon`);
    expect(sql).toContain(`revoke all on function ${sig} from authenticated`);
    expect(sql).toContain(`grant execute on function ${sig} to service_role`);
    expect(sql).not.toMatch(/grant[^;]*to (public|anon|authenticated)/i);
  });
});
