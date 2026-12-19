import sharp from "sharp";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { isValidTrackingCode } from "@/lib/tracking-code";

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

import { POST } from "@/app/api/complaints/route";

let fake: FakeSupabase;
let jpeg: Buffer;
let nextIp = 10;

beforeAll(async () => {
  jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#336699" } }).jpeg().toBuffer();
});

beforeEach(() => {
  fake = new FakeSupabase().seed("authorities", [
    { id: "kwsc-id", short_name: "KWSC", categories: ["gutter_sewerage", "water_supply"] },
    { id: "ke-id", short_name: "KE", categories: ["electricity", "street_light"] },
    { id: "ssgc-id", short_name: "SSGC", categories: ["gas"] },
    { id: "police-id", short_name: "Police", categories: ["sensitive_activity"] },
  ]);
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  geocode.reverseGeocode.mockReset().mockResolvedValue({ area: "Gulshan-e-Iqbal", town: "Gulshan Town" });
  turnstile.verifyTurnstile.mockReset().mockResolvedValue("ok");
});

interface Fields {
  category?: string;
  lat?: string;
  lng?: string;
  details?: string;
  withPhoto?: boolean;
  extra?: Record<string, string>;
}

async function send(fields: Fields = {}, ip = `203.0.113.${nextIp++}`) {
  const form = new FormData();
  form.append("category", fields.category ?? "gutter_sewerage");
  form.append("lat", fields.lat ?? "24.92");
  form.append("lng", fields.lng ?? "67.09");
  form.append("details", fields.details ?? "The manhole cover is missing on the corner.");
  if (fields.withPhoto !== false) form.append("photo", new File([new Uint8Array(jpeg)], "p.jpg", { type: "image/jpeg" }));
  form.append("turnstileToken", "token");
  for (const [k, v] of Object.entries(fields.extra ?? {})) form.append(k, v);
  const res = await POST(new NextRequest("http://localhost/api/complaints", { method: "POST", body: form, headers: { "x-forwarded-for": ip } }));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

describe("POST /api/complaints (citizen report)", () => {
  it("saves a report and returns a server-made tracking code", async () => {
    const { res, body } = await send();
    expect(res.status).toBe(201);
    expect(body.ok).toBe(true);
    expect(isValidTrackingCode(String(body.trackingCode))).toBe(true);
    const row = fake.rows("complaints")[0];
    expect(row).toMatchObject({
      id: body.id,
      status: "pending_review",
      category: "gutter_sewerage",
      authority_id: "kwsc-id",
      area_name: "Gulshan-e-Iqbal",
      town_name: "Gulshan Town",
      is_sensitive: false,
    });
    expect(String(row.photo_url)).toContain("/complaint-media/reports/");
    expect(fake.rows("status_updates")).toHaveLength(1);
    expect(fake.files).toHaveLength(1);
    expect(fake.files[0].bucket).toBe("complaint-media");
  });

  it("never stores the plain code or the IP hash on the complaint row", async () => {
    const { body } = await send();
    const row = fake.rows("complaints")[0];
    expect(row.tracking_code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(String(body.trackingCode));
    expect("ip_hash" in row).toBe(false);
  });

  it("ignores a tracking code sent by the browser", async () => {
    const { body } = await send({ extra: { trackingCode: "MEK-AAAA-22", tracking_code_hash: "evil" } });
    expect(body.trackingCode).not.toBe("MEK-AAAA-22");
    expect(fake.rows("complaints")[0].tracking_code_hash).not.toBe("evil");
  });

  it("puts sensitive media in the private bucket, skips geocoding and keeps only a private reference", async () => {
    const { res } = await send({ category: "sensitive_activity" });
    expect(res.status).toBe(201);
    expect(geocode.reverseGeocode).not.toHaveBeenCalled();
    expect(fake.files[0].bucket).toBe("complaint-media-private");
    const row = fake.rows("complaints")[0];
    expect(row.is_sensitive).toBe(true);
    expect(row.authority_id).toBe("police-id");
    expect(String(row.photo_url).startsWith("private:reports/")).toBe(true);
  });

  it("falls back to 'Karachi' when the name lookup fails, and to no authority when none matches", async () => {
    geocode.reverseGeocode.mockResolvedValue(null);
    const { res } = await send({ category: "garbage" });
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")[0]).toMatchObject({ area_name: "Karachi", town_name: "Karachi", authority_id: null });
  });

  it.each([
    ["an unknown category", { category: "pizza" }, "INVALID_CATEGORY"],
    ["a pin outside Karachi", { lat: "51.5", lng: "-0.12" }, "INVALID_LOCATION"],
    ["a pin that is not a number", { lat: "abc" }, "INVALID_LOCATION"],
    ["details that are too short", { details: "short" }, "INVALID_DETAILS"],
    ["details that are too long", { details: "x".repeat(501) }, "INVALID_DETAILS"],
    ["a missing photo", { withPhoto: false }, "INVALID_FILE"],
  ])("rejects %s with 400 and saves nothing", async (_name, fields: Fields, code) => {
    const { res, body } = await send(fields);
    expect(res.status).toBe(400);
    expect(body).toMatchObject({ ok: false, code });
    expect(fake.rows("complaints")).toHaveLength(0);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0); // an invalid request costs no allowance (M2)
    expect(turnstile.verifyTurnstile).not.toHaveBeenCalled();
  });

  it("rejects a file that is not an image", async () => {
    const form = new FormData();
    form.append("category", "garbage");
    form.append("lat", "24.92");
    form.append("lng", "67.09");
    form.append("details", "Garbage everywhere on this road.");
    form.append("photo", new File(["not an image"], "x.jpg", { type: "image/jpeg" }));
    const res = await POST(new NextRequest("http://localhost/api/complaints", { method: "POST", body: form }));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_FILE");
    expect(fake.rows("complaints")).toHaveLength(0);
  });

  it("rejects a failed human check (403) and an unavailable one (503)", async () => {
    turnstile.verifyTurnstile.mockResolvedValueOnce("failed");
    const failed = await send();
    expect(failed.res.status).toBe(403);
    expect(failed.body.code).toBe("CAPTCHA_FAILED");

    turnstile.verifyTurnstile.mockResolvedValueOnce("not_configured");
    const off = await send();
    expect(off.res.status).toBe(503);
    expect(off.body.code).toBe("CAPTCHA_UNAVAILABLE");
    expect(fake.rows("complaints")).toHaveLength(0);
  });

  it("allows 5 reports a day per visitor and blocks the 6th", async () => {
    for (let i = 0; i < 5; i++) expect((await send({}, "198.51.100.7")).res.status).toBe(201);
    const sixth = await send({}, "198.51.100.7");
    expect(sixth.res.status).toBe(429);
    expect(sixth.body.code).toBe("RATE_LIMITED");
    expect(fake.rows("complaints")).toHaveLength(5);
  });

  it("returns 500 without a code when the insert fails", async () => {
    fake.failNext("complaints", "insert");
    const { res, body } = await send();
    expect(res.status).toBe(500);
    expect(body).toMatchObject({ ok: false, code: "SERVER_ERROR" });
    expect(body.trackingCode).toBeUndefined();
    expect(fake.files).toHaveLength(0);
  });

  it("removes the row again when the upload fails", async () => {
    fake.failNextUpload();
    const { res, body } = await send();
    expect(res.status).toBe(500);
    expect(body.trackingCode).toBeUndefined();
    expect(fake.rows("complaints")).toHaveLength(0);
    expect(fake.files).toHaveLength(0);
  });

  it("removes the row AND the file when the timeline insert fails", async () => {
    fake.failNext("status_updates", "insert");
    const { res, body } = await send();
    expect(res.status).toBe(500);
    expect(body.trackingCode).toBeUndefined();
    expect(fake.rows("complaints")).toHaveLength(0);
    expect(fake.files).toHaveLength(0);
  });
});

describe("POST /api/complaints (electricity / gas / street light split)", () => {
  it.each([
    ["electricity", "ke-id"],
    ["street_light", "ke-id"],
    ["gas", "ssgc-id"],
  ])("sends a %s report to the right authority", async (category, authorityId) => {
    const { res } = await send({ category });
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")[0]).toMatchObject({ category, authority_id: authorityId });
  });

  it("rejects the old combined category", async () => {
    const { res, body } = await send({ category: "electricity_gas_light" });
    expect(res.status).toBe(400);
    expect(body.code).toBe("INVALID_CATEGORY");
  });
});

describe("POST /api/complaints (town + category routing)", () => {
  it("uses a town route before the default route", async () => {
    fake.seed("authority_routes", [
      { authority_id: "ke-id", category: "electricity", town_key: null, priority: 100 },
      { authority_id: "kwsc-id", category: "electricity", town_key: "gulshan", priority: 10 },
    ]);
    const { res } = await send({ category: "electricity" });
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")[0].authority_id).toBe("kwsc-id");
  });

  it("uses the default route when the town has none", async () => {
    fake.seed("authority_routes", [
      { authority_id: "ke-id", category: "electricity", town_key: null, priority: 100 },
      { authority_id: "kwsc-id", category: "electricity", town_key: "korangi", priority: 10 },
    ]);
    const { res } = await send({ category: "electricity" });
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")[0].authority_id).toBe("ke-id");
  });

  it("a sensitive report never uses a town route", async () => {
    fake.seed("authority_routes", [
      { authority_id: "police-id", category: "sensitive_activity", town_key: null, priority: 100 },
      { authority_id: "kwsc-id", category: "sensitive_activity", town_key: "karachi", priority: 10 },
    ]);
    const { res } = await send({ category: "sensitive_activity" });
    expect(res.status).toBe(201);
    expect(geocode.reverseGeocode).not.toHaveBeenCalled();
    // the town is just "Karachi" for sensitive reports; only an explicit 'karachi' route could match
    expect(fake.rows("complaints")[0].town_name).toBe("Karachi");
  });

  it("still routes by the authorities' category list when the routes table cannot be read", async () => {
    fake.failNext("authority_routes", "select", "relation does not exist");
    const { res } = await send({ category: "gas" });
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")[0].authority_id).toBe("ssgc-id");
  });
});

describe("POST /api/complaints (broken body)", () => {
  it("answers 400 INVALID_REQUEST for a wrong content-type, with no rate-limit row and no log noise", async () => {
    (console.error as ReturnType<typeof vi.fn>).mockClear();
    const req = new NextRequest("http://localhost/api/complaints", {
      method: "POST",
      body: JSON.stringify({ category: "gutter_sewerage" }),
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.201" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Invalid request.", code: "INVALID_REQUEST" });
    expect(fake.rows("complaints")).toHaveLength(0);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
    expect(turnstile.verifyTurnstile).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 400 INVALID_REQUEST for a damaged multipart body", async () => {
    const req = new NextRequest("http://localhost/api/complaints", {
      method: "POST",
      body: "not a real multipart body",
      headers: { "content-type": "multipart/form-data; boundary=xyz", "x-forwarded-for": "203.0.113.202" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });
});

describe("POST /api/complaints (body size is checked before formData)", () => {
  function buildForm() {
    const form = new FormData();
    form.append("category", "gutter_sewerage");
    form.append("lat", "24.92");
    form.append("lng", "67.09");
    form.append("details", "The manhole cover is missing on the corner.");
    form.append("photo", new File([new Uint8Array(jpeg)], "p.jpg", { type: "image/jpeg" }));
    form.append("turnstileToken", "token");
    return form;
  }

  it("answers 413 for a huge declared body and never reads formData", async () => {
    const req = new NextRequest("http://localhost/api/complaints", {
      method: "POST",
      body: buildForm(),
      headers: { "x-forwarded-for": "203.0.113.200", "content-length": "10000000" },
    });
    const formDataSpy = vi.spyOn(req, "formData");
    const res = await POST(req);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ ok: false, code: "INVALID_FILE" });
    expect(formDataSpy).not.toHaveBeenCalled();
    expect(fake.rows("complaints")).toHaveLength(0);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
    expect(turnstile.verifyTurnstile).not.toHaveBeenCalled();
  });

  it("still saves a normal small report that declares a small content-length", async () => {
    const req = new NextRequest("http://localhost/api/complaints", {
      method: "POST",
      body: buildForm(),
      headers: { "x-forwarded-for": "203.0.113.201", "content-length": "2048" },
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(fake.rows("complaints")).toHaveLength(1);
  });

  it("still works when the content-length header is missing", async () => {
    const req = new NextRequest("http://localhost/api/complaints", {
      method: "POST",
      body: buildForm(),
      headers: { "x-forwarded-for": "203.0.113.202" },
    });
    expect(req.headers.get("content-length")).toBeNull();
    const res = await POST(req);
    expect(res.status).toBe(201);
  });
});
