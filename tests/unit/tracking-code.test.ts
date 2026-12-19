import { afterEach, describe, expect, it, vi } from "vitest";
import {
  generateTrackingCode,
  getClientIp,
  hashIp,
  hashTrackingCode,
  isValidTrackingCode,
  verifyTrackingCode,
} from "@/lib/tracking-code";

const ORIGINAL_SECRET = process.env.TRACKING_CODE_SECRET;

afterEach(() => {
  vi.unstubAllEnvs();
  process.env.TRACKING_CODE_SECRET = ORIGINAL_SECRET;
});

describe("generateTrackingCode", () => {
  it("always makes a valid MEK-XXXX-XX code", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateTrackingCode();
      expect(code).toMatch(/^MEK-[A-Z2-9]{4}-[A-Z2-9]{2}$/);
      expect(isValidTrackingCode(code)).toBe(true);
    }
  });

  it("never uses the look-alike characters 0, 1, O, I", () => {
    const chars = Array.from({ length: 300 }, () => generateTrackingCode().replace(/^MEK-/, "").replace("-", "")).join("");
    expect(chars).not.toMatch(/[01OI]/);
  });

  it("does not repeat in a normal-size sample", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateTrackingCode()));
    // 32^6 is about 1.07 billion, so 2000 codes colliding would be a red flag.
    expect(codes.size).toBeGreaterThan(1990);
  });
});

describe("isValidTrackingCode", () => {
  it.each(["MEK-ABCD-23", "MEK-2345-XY", "MEK-ZZZZ-99"])("accepts %s", (code) => {
    expect(isValidTrackingCode(code)).toBe(true);
  });

  it.each([
    "",
    "MEK-ABCD-2", // too short
    "MEK-ABCD-234", // too long
    "MEK-ABC-23", // first part too short
    "mek-abcd-23", // lowercase (callers upper-case first)
    "MEK-ABCO-23", // O is not allowed
    "MEK-ABC1-23", // 1 is not allowed
    "MEK-ABCD-I2", // I is not allowed
    "XXX-ABCD-23",
    " MEK-ABCD-23",
    "MEK-ABCD-23\n",
  ])("rejects %j", (code) => {
    expect(isValidTrackingCode(code)).toBe(false);
  });
});

describe("hashTrackingCode / verifyTrackingCode", () => {
  it("is stable and hides the plain code", () => {
    const hash = hashTrackingCode("MEK-ABCD-23");
    expect(hash).toBe(hashTrackingCode("MEK-ABCD-23"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("ABCD");
  });

  it("ignores case and surrounding spaces", () => {
    expect(hashTrackingCode("  mek-abcd-23 ")).toBe(hashTrackingCode("MEK-ABCD-23"));
  });

  it("gives different hashes for different codes", () => {
    expect(hashTrackingCode("MEK-ABCD-23")).not.toBe(hashTrackingCode("MEK-ABCD-24"));
  });

  it("changes when the server secret changes", () => {
    const before = hashTrackingCode("MEK-ABCD-23");
    process.env.TRACKING_CODE_SECRET = "another-secret-0123456789abcdef";
    expect(hashTrackingCode("MEK-ABCD-23")).not.toBe(before);
  });

  it("verifies the right code and refuses the wrong one", () => {
    const stored = hashTrackingCode("MEK-ABCD-23");
    expect(verifyTrackingCode("MEK-ABCD-23", stored)).toBe(true);
    expect(verifyTrackingCode("mek-abcd-23", stored)).toBe(true);
    expect(verifyTrackingCode("MEK-ABCD-24", stored)).toBe(false);
    expect(verifyTrackingCode("MEK-ABCD-23", "not-a-hash")).toBe(false);
  });

  it("throws when TRACKING_CODE_SECRET is missing", () => {
    delete process.env.TRACKING_CODE_SECRET;
    expect(() => hashTrackingCode("MEK-ABCD-23")).toThrow(/TRACKING_CODE_SECRET is not set/);
  });

  it("refuses a short secret in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.TRACKING_CODE_SECRET = "short";
    expect(() => hashTrackingCode("MEK-ABCD-23")).toThrow(/too short/);
  });
});

describe("hashIp", () => {
  const day1 = new Date("2026-09-28T10:00:00Z");
  const sameDayLater = new Date("2026-09-28T23:59:00Z");
  const day2 = new Date("2026-09-29T00:01:00Z");

  it("is the same for one IP on one UTC day", () => {
    expect(hashIp("203.0.113.5", day1)).toBe(hashIp("203.0.113.5", sameDayLater));
  });

  it("changes every UTC day, so old hashes cannot be linked to new ones", () => {
    expect(hashIp("203.0.113.5", day1)).not.toBe(hashIp("203.0.113.5", day2));
  });

  it("differs per IP and never equals the tracking-code hash of the same text", () => {
    expect(hashIp("203.0.113.5", day1)).not.toBe(hashIp("203.0.113.6", day1));
    expect(hashIp("MEK-ABCD-23", day1)).not.toBe(hashTrackingCode("MEK-ABCD-23"));
  });

  it("does not contain the raw IP", () => {
    expect(hashIp("203.0.113.5", day1)).not.toContain("203");
  });
});

describe("getClientIp", () => {
  const h = (headers: Record<string, string>) => new Headers(headers);

  it("prefers the Vercel header, which visitors cannot fake", () => {
    expect(getClientIp(h({ "x-vercel-forwarded-for": "198.51.100.7", "x-forwarded-for": "203.0.113.9" }))).toBe(
      "198.51.100.7"
    );
  });

  it("uses the first address of x-forwarded-for", () => {
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip (dev/test only), then to the shared 'unknown' bucket", () => {
    expect(getClientIp(h({ "x-real-ip": "203.0.113.20" }))).toBe("203.0.113.20");
    expect(getClientIp(h({}))).toBe("unknown");
  });

  it("ignores values that are not IP addresses", () => {
    expect(getClientIp(h({ "x-forwarded-for": "not-an-ip", "x-real-ip": "<script>" }))).toBe("unknown");
  });

  it("accepts IPv6", () => {
    expect(getClientIp(h({ "x-forwarded-for": "2001:db8::1" }))).toBe("2001:db8::1");
  });
});
