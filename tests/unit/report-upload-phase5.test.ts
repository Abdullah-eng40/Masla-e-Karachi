// Final touch, phase 5: report + after-photo upload hardening.
import sharp from "sharp";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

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
// Same module, but processMedia is wrapped so a test can make it fail in an unexpected way.
vi.mock("@/lib/image", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/image")>();
  return { ...actual, processMedia: vi.fn(actual.processMedia) };
});
import { MediaError, processMedia } from "@/lib/image";
import { POST as report } from "@/app/api/complaints/route";
import { POST as upload } from "@/app/api/upload/route";

const C_ID = "cccccccc-0000-4000-8000-000000000001";
let fake: FakeSupabase;
let jpeg: Buffer;
let nextIp = 10;

beforeAll(async () => {
  jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#336699" } }).jpeg().toBuffer();
});

beforeEach(() => {
  fake = new FakeSupabase().seed("authorities", [{ id: "kmc-id", slug: "kmc", short_name: "KMC", categories: ["garbage"] }]);
  fake.seed("complaints", [
    { id: C_ID, authority_id: "kmc-id", status: "published", category: "garbage", description: "d", area_name: "a", town_name: "t", is_sensitive: false, created_at: "2026-09-01T00:00:00Z" },
  ]);
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  geocode.reverseGeocode.mockReset().mockResolvedValue({ area: "Gulshan-e-Iqbal", town: "Gulshan Town" });
  turnstile.verifyTurnstile.mockReset().mockResolvedValue("ok");
  vi.mocked(processMedia).mockClear();
});

const photo = () => new File([new Uint8Array(jpeg)], "p.jpg", { type: "image/jpeg" });
async function send(details = "The manhole cover is missing on the corner.", ip = `203.0.113.${nextIp++}`) {
  const form = new FormData();
  form.append("category", "garbage");
  form.append("lat", "24.92");
  form.append("lng", "67.09");
  form.append("details", details);
  form.append("photo", photo());
  form.append("turnstileToken", "token");
  const res = await report(new NextRequest("http://localhost/api/complaints", { method: "POST", body: form, headers: { "x-forwarded-for": ip } }));
  return { res, body: await res.clone().json() };
}
async function sendUpload(ip = `203.0.113.${nextIp++}`) {
  const form = new FormData();
  form.append("file", photo());
  form.append("complaintId", C_ID);
  form.append("purpose", "citizen_fix_after_photo");
  return upload(new NextRequest("http://localhost/api/upload", { method: "POST", body: form, headers: { "x-forwarded-for": ip } }));
}

describe("complaint text is cleaned", () => {
  it("removes control characters and direction overrides but keeps Urdu, joiners, new lines and tabs", async () => {
    const text = "Gutter\u0000 is‮ open⁦ here\u0007\u007F\u0085.\n\tابلتا ہوا گٹر‌ نمبر‏ 5";
    const { res } = await send(text);
    expect(res.status).toBe(201);
    // multipart form data turns \n into \r\n on the way; compare without that difference
    const stored = (fake.rows("complaints").find((c) => c.id !== C_ID)!.description as string).replace(/\r\n/g, "\n");
    expect(stored).toBe("Gutter is open here.\n\tابلتا ہوا گٹر‌ نمبر‏ 5");
  });

  it("counts the length AFTER cleaning (hidden characters cannot fill the minimum)", async () => {
    const { res, body } = await send("a\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000b‮‮");
    expect(res.status).toBe(400);
    expect(body.code).toBe("INVALID_DETAILS");
  });
});

describe("report answers are never cached", () => {
  it("201 (tracking code), 400 and 429 all say no-store", async () => {
    const ok = await send();
    expect(ok.res.status).toBe(201);
    expect(ok.res.headers.get("cache-control")).toBe("no-store");
    expect((await send("short")).res.headers.get("cache-control")).toBe("no-store");
    for (let i = 0; i < 5; i++) await send(undefined, "198.51.100.7");
    const limited = await send(undefined, "198.51.100.7");
    expect(limited.res.status).toBe(429);
    expect(limited.res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("a connection over its daily limit is refused before the expensive work", () => {
  it("6th report: 429 without calling Turnstile or decoding the photo", async () => {
    for (let i = 0; i < 5; i++) expect((await send(undefined, "198.51.100.9")).res.status).toBe(201);
    turnstile.verifyTurnstile.mockClear();
    vi.mocked(processMedia).mockClear();
    const sixth = await send(undefined, "198.51.100.9");
    expect(sixth.res.status).toBe(429);
    expect(turnstile.verifyTurnstile).not.toHaveBeenCalled();
    expect(processMedia).not.toHaveBeenCalled();
  });

  it("an invalid request still costs no allowance", async () => {
    for (let i = 0; i < 8; i++) expect((await send("short", "198.51.100.10")).res.status).toBe(400);
    expect(fake.rows("rate_limit_hits")).toEqual([]);
    expect((await send(undefined, "198.51.100.10")).res.status).toBe(201);
  });

  it("answers 503 (not a pass) when the limit table cannot be read", async () => {
    const original = fake.from.bind(fake);
    vi.spyOn(fake, "from").mockImplementation((table: string) => {
      if (table === "rate_limit_hits") throw new Error("db down");
      return original(table);
    });
    const { res } = await send();
    expect([500, 503]).toContain(res.status);
    expect(fake.rows("complaints").filter((c) => c.id !== C_ID)).toEqual([]);
  });
});

describe("internal error text never reaches the visitor", () => {
  const LEAK = "vips_foreign_load: /srv/app/node_modules/sharp secret-path";

  it("report: a MediaError message is shown, any other error gives a generic answer and is not echoed", async () => {
    vi.mocked(processMedia).mockRejectedValueOnce(new MediaError("File exceeds the 4MB limit."));
    const safe = await send();
    expect(safe.res.status).toBe(400);
    expect(safe.body.error).toBe("File exceeds the 4MB limit.");

    vi.mocked(processMedia).mockRejectedValueOnce(new Error(LEAK));
    const hidden = await send();
    expect(hidden.res.status).toBe(400);
    expect(hidden.body.code).toBe("INVALID_FILE");
    expect(JSON.stringify(hidden.body)).not.toContain("vips");
    expect(JSON.stringify(hidden.body)).not.toContain("/srv");
  });

  it("upload: same rule", async () => {
    vi.mocked(processMedia).mockRejectedValueOnce(new Error(LEAK));
    const res = await sendUpload();
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).not.toContain("vips");
    vi.mocked(processMedia).mockRejectedValueOnce(new MediaError("Unsupported file type. Please upload a photo (JPG or PNG)."));
    const safe = await sendUpload();
    expect((await safe.json()).error).toContain("Unsupported file type");
  });

  it("every message processMedia throws on its own is a MediaError", async () => {
    const actual = await vi.importActual<typeof import("@/lib/image")>("@/lib/image");
    for (const file of [
      new File([], "e.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], "x.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array(jpeg)], "x.mp4", { type: "video/mp4" }),
      new File([new Uint8Array(jpeg)], "x.bin", { type: "application/octet-stream" }),
      new File([new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')], "x.svg", { type: "image/jpeg" }),
    ]) {
      await expect(actual.processMedia(file)).rejects.toBeInstanceOf(actual.MediaError);
    }
  });
});
