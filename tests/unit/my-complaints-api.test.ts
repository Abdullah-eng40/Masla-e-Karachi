import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { hashTrackingCode } from "@/lib/tracking-code";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { POST } from "@/app/api/my-complaints/route";

const CODE_A = "MEK-AB3K-7Q";
const CODE_B = "MEK-ZZ99-22";
const authority = { name_en: "KWSC", name_ur: "کے ڈبلیو ایس سی", short_name: "KWSC" };
let fake: FakeSupabase;

beforeEach(() => {
  fake = new FakeSupabase().seed("complaints", [
    { id: "c1", category: "garbage", status: "published", area_name: "Block 5", town_name: "Gulshan", is_sensitive: false,
      created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-02T00:00:00Z", tracking_code_hash: hashTrackingCode(CODE_A), authority },
    { id: "c2", category: "sensitive_activity", status: "pending_review", area_name: "Exact street", town_name: "Karachi", is_sensitive: true,
      created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-02T00:00:00Z", tracking_code_hash: hashTrackingCode(CODE_B), authority: null },
  ]);
  state.fake = fake;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const call = (body: unknown, ip = "203.0.113.50") =>
  POST(new NextRequest("http://localhost/api/my-complaints", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": ip } }));

describe("POST /api/my-complaints", () => {
  it("returns the status of known codes and null for unknown ones, in the same order", async () => {
    const res = await call({ codes: [CODE_A, "MEK-AAAA-22"] });
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results[0]).toMatchObject({ code: CODE_A, complaint: { id: "c1", status: "published", areaName: "Block 5" } });
    expect(results[1]).toEqual({ code: "MEK-AAAA-22", complaint: null });
  });

  it("hides the exact area of a sensitive complaint", async () => {
    const { results } = await (await call({ codes: [CODE_B] })).json();
    expect(results[0].complaint.areaName).toBe("Location withheld");
    expect(JSON.stringify(results)).not.toContain("Exact street");
  });

  it("accepts lower-case codes and ignores duplicates", async () => {
    const { results } = await (await call({ codes: [CODE_A.toLowerCase(), CODE_A] })).json();
    expect(results).toHaveLength(1);
  });

  it.each([
    ["no body", undefined],
    ["an empty list", { codes: [] }],
    ["more than 30 codes", { codes: Array.from({ length: 31 }, () => CODE_A) }],
    ["a malformed code", { codes: ["nope"] }],
    ["codes that are not strings", { codes: [123] }],
  ])("rejects %s with 400 and does not use up the allowance", async (_n, body) => {
    const res = await call(body);
    expect(res.status).toBe(400);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  describe("tracking-code guessing limit (400 lookups per hour per IP, one per code)", () => {
    const CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    /** n different valid tracking codes. */
    const codes = (n: number, offset = 0) =>
      Array.from({ length: n }, (_, i) => `MEK-${CHARS[(i + offset) % CHARS.length]}${CHARS[Math.floor((i + offset) / CHARS.length)]}AA-22`);
    const used = () => fake.rows("rate_limit_hits").length;
    const IP = "198.51.100.9";

    it("a request with 30 codes costs 30 lookups", async () => {
      expect((await call({ codes: codes(30) }, IP)).status).toBe(200);
      expect(used()).toBe(30);
    });

    it("the 14th request of 30 codes in one hour is refused (13 x 30 = 390 fits, 14 x 30 = 420 does not)", async () => {
      for (let i = 0; i < 13; i++) expect((await call({ codes: codes(30, i) }, IP)).status).toBe(200);
      const res = await call({ codes: codes(30) }, IP);
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ ok: false, error: expect.any(String), code: "RATE_LIMITED" });
      expect(used()).toBe(390); // the refused request left nothing behind
    });

    it("single-code requests are limited at 400 per hour", async () => {
      for (let i = 0; i < 400; i++) expect((await call({ codes: [CODE_A] }, IP)).status).toBe(200);
      expect((await call({ codes: [CODE_A] }, IP)).status).toBe(429);
    });

    it("duplicates and lower-case copies of one code cost one lookup", async () => {
      await call({ codes: [CODE_A, CODE_A, CODE_A.toLowerCase()] }, IP);
      expect(used()).toBe(1);
    });

    it("an invalid request (bad format, too many codes, no codes) costs nothing", async () => {
      await call({ codes: [CODE_A, "nope"] }, IP);
      await call({ codes: Array.from({ length: 31 }, () => CODE_A) }, IP);
      await call({ codes: [] }, IP);
      expect(used()).toBe(0);
    });

    it("another IP has its own allowance", async () => {
      for (let i = 0; i < 400; i++) await call({ codes: [CODE_A] }, IP);
      expect((await call({ codes: [CODE_A] }, IP)).status).toBe(429);
      expect((await call({ codes: [CODE_A] }, "198.51.100.10")).status).toBe(200);
    });

    it("answers 503 (not 200) when the limiter is broken, and keeps the response shape", async () => {
      fake.failNext("rate_limit_hits", "insert");
      const res = await call({ codes: [CODE_A] }, IP);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, error: expect.any(String), code: "RATE_LIMITED" });
    });

    it("a normal notification watcher (5 codes every 3 minutes) stays far below the limit", async () => {
      // 20 checks per hour x 5 codes = 100 lookups
      for (let i = 0; i < 20; i++) expect((await call({ codes: codes(5) }, IP)).status).toBe(200);
      expect(used()).toBe(100);
    });
  });
});
