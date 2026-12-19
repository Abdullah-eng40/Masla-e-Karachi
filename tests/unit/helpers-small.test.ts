import { afterEach, describe, expect, it, vi } from "vitest";
import { safeEqual } from "@/lib/secure-compare";
import { officialTokenMatches } from "@/lib/official-token";
import { buildAfterPhotoPath, isUuid } from "@/lib/media-path";
import { createDeviceCookie, readDeviceId, voteIpKey, voterHash } from "@/lib/voter";

vi.mock("@/lib/supabase/server", () => ({ MEDIA_BUCKET: "complaint-media", PRIVATE_MEDIA_BUCKET: "complaint-media-private" }));

afterEach(() => vi.unstubAllEnvs());

describe("safeEqual", () => {
  it("compares strings of any length", () => {
    expect(safeEqual("secret", "secret")).toBe(true);
    expect(safeEqual("secret", "Secret")).toBe(false);
    expect(safeEqual("a", "a-much-longer-value")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("officialTokenMatches", () => {
  it("is always false when OFFICIAL_ACCESS_TOKEN is not set", () => {
    vi.stubEnv("OFFICIAL_ACCESS_TOKEN", "");
    expect(officialTokenMatches("")).toBe(false);
    expect(officialTokenMatches("anything")).toBe(false);
  });

  it("accepts only the exact token", () => {
    vi.stubEnv("OFFICIAL_ACCESS_TOKEN", "token-123");
    expect(officialTokenMatches("token-123")).toBe(true);
    expect(officialTokenMatches("token-124")).toBe(false);
    expect(officialTokenMatches(null)).toBe(false);
    expect(officialTokenMatches(["token-123"])).toBe(false);
  });
});

describe("media-path", () => {
  it("isUuid accepts UUIDs only", () => {
    expect(isUuid("33333333-3333-4333-8333-333333333333")).toBe(true);
    expect(isUuid("33333333-3333-4333-8333-33333333333")).toBe(false);
    expect(isUuid("../../etc/passwd")).toBe(false);
    expect(isUuid(123)).toBe(false);
  });

  it("builds the one shape of after-photo path the server creates", () => {
    expect(buildAfterPhotoPath("citizen_fix_after_photo", "AAAAAAAA-1111-4111-8111-111111111111", "rnd")).toBe(
      "citizen_fix_after_photo/aaaaaaaa-1111-4111-8111-111111111111-rnd.jpg"
    );
  });
});

describe("voter identity cookie", () => {
  it("round-trips a signed cookie", () => {
    const { deviceId, cookieValue } = createDeviceCookie();
    expect(readDeviceId(cookieValue)).toBe(deviceId);
  });

  it("refuses a tampered, foreign or empty cookie", () => {
    const { deviceId, cookieValue } = createDeviceCookie();
    expect(readDeviceId(`${deviceId}.${"A".repeat(43)}`)).toBeNull();
    expect(readDeviceId(cookieValue.replace(deviceId, "00000000-0000-4000-8000-000000000000"))).toBeNull();
    expect(readDeviceId("garbage")).toBeNull();
    expect(readDeviceId(undefined)).toBeNull();
  });

  it("voter hash depends on the device only (not the IP), and the vote key differs from the voter hash", () => {
    expect(voterHash("d1")).toBe(voterHash("d1"));
    expect(voterHash("d1")).not.toBe(voterHash("d2"));
    expect(voteIpKey("1.2.3.4")).not.toBe(voterHash("d1"));
  });
});
