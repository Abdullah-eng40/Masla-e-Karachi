import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { authenticateHelper, hashHelperToken, helperTypeAllowed } from "@/lib/helper-token";

const H1 = "hhhhhhhh-0000-4000-8000-000000000001";
const H_UNVERIFIED = "hhhhhhhh-0000-4000-8000-000000000002";
const H_INACTIVE = "hhhhhhhh-0000-4000-8000-000000000003";
const TOKEN = "mek_help_token_for_tests";

let fake: FakeSupabase;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fake = new FakeSupabase();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  fake.seed("helper_profiles", [
    { id: H1, slug: "green-karachi", name_en: "Green Karachi", name_ur: "گرین کراچی", helper_type: "ngo", is_verified: true, is_active: true },
    { id: H_UNVERIFIED, slug: "new-person", name_en: "New Person", name_ur: "نیا", helper_type: "individual", is_verified: false, is_active: true },
    { id: H_INACTIVE, slug: "stopped", name_en: "Stopped", name_ur: "بند", helper_type: "individual", is_verified: true, is_active: false },
  ]);
  fake.seed("helper_credentials", [
    { id: "k1", helper_id: H1, label: "green-karachi", token_hash: hashHelperToken(TOKEN), is_active: true, last_used_at: null },
    { id: "k2", helper_id: H1, label: "old", token_hash: hashHelperToken("revoked-token"), is_active: false },
    { id: "k3", helper_id: H_UNVERIFIED, label: "new-person", token_hash: hashHelperToken("unverified-token"), is_active: true },
    { id: "k4", helper_id: H_INACTIVE, label: "stopped", token_hash: hashHelperToken("inactive-profile-token"), is_active: true },
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("hashHelperToken", () => {
  it("is SHA-256 hex", () => {
    expect(hashHelperToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hashHelperToken(TOKEN)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashHelperToken("a")).not.toBe(hashHelperToken("b"));
  });
});

describe("authenticateHelper", () => {
  it("accepts a good token and returns the helper (and marks it as used)", async () => {
    const helper = await authenticateHelper(fake.asClient(), TOKEN);
    expect(helper).toEqual({
      credentialId: "k1",
      id: H1,
      slug: "green-karachi",
      nameEn: "Green Karachi",
      nameUr: "گرین کراچی",
      helperType: "ngo",
    });
    expect(typeof fake.rows("helper_credentials")[0].last_used_at).toBe("string");
  });

  it("returns null for a wrong token", async () => {
    expect(await authenticateHelper(fake.asClient(), "mek_help_wrong")).toBeNull();
  });

  it("returns null for a revoked (inactive) credential", async () => {
    expect(await authenticateHelper(fake.asClient(), "revoked-token")).toBeNull();
  });

  it("returns null when the profile is not verified", async () => {
    expect(await authenticateHelper(fake.asClient(), "unverified-token")).toBeNull();
    expect(fake.rows("helper_credentials")[2].last_used_at).toBeUndefined();
  });

  it("returns null when the profile is not active", async () => {
    expect(await authenticateHelper(fake.asClient(), "inactive-profile-token")).toBeNull();
  });

  it("returns null for a missing or non-text token", async () => {
    expect(await authenticateHelper(fake.asClient(), undefined)).toBeNull();
    expect(await authenticateHelper(fake.asClient(), null)).toBeNull();
    expect(await authenticateHelper(fake.asClient(), "")).toBeNull();
    expect(await authenticateHelper(fake.asClient(), 12345)).toBeNull();
  });

  it("refuses a token longer than 200 characters without asking the database", async () => {
    const tooLong = "x".repeat(201);
    fake.seed("helper_credentials", [
      { id: "k5", helper_id: H1, label: "long", token_hash: hashHelperToken(tooLong), is_active: true },
    ]);
    fake.failNext("helper_credentials", "select", "must not be called");
    expect(await authenticateHelper(fake.asClient(), tooLong)).toBeNull();
    // the failure is still waiting: the database was never asked
    await expect(authenticateHelper(fake.asClient(), TOKEN)).rejects.toMatchObject({ message: "must not be called" });
  });

  it("accepts a token of exactly 200 characters", async () => {
    const edge = "y".repeat(200);
    fake.seed("helper_credentials", [
      { id: "k6", helper_id: H1, label: "edge", token_hash: hashHelperToken(edge), is_active: true },
    ]);
    expect((await authenticateHelper(fake.asClient(), edge))?.id).toBe(H1);
  });

  it("throws (so the caller answers 500, not 401) when the credential lookup fails", async () => {
    fake.failNext("helper_credentials", "select", "db down");
    await expect(authenticateHelper(fake.asClient(), TOKEN)).rejects.toMatchObject({ message: "db down" });
  });

  it("throws when the profile lookup fails", async () => {
    fake.failNext("helper_profiles", "select", "db down");
    await expect(authenticateHelper(fake.asClient(), TOKEN)).rejects.toMatchObject({ message: "db down" });
  });

  it("still lets the helper in when the last-used update fails, and never logs the token", async () => {
    fake.failNext("helper_credentials", "update", "update failed");
    expect((await authenticateHelper(fake.asClient(), TOKEN))?.id).toBe(H1);
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(TOKEN);
  });
});

describe("helperTypeAllowed", () => {
  it("always allows individual and ngo", () => {
    expect(helperTypeAllowed("individual")).toBe(true);
    expect(helperTypeAllowed("ngo")).toBe(true);
  });

  it("refuses party by default and unless HELPER_ALLOW_PARTY is exactly true", () => {
    vi.stubEnv("HELPER_ALLOW_PARTY", "");
    expect(helperTypeAllowed("party")).toBe(false);
    vi.stubEnv("HELPER_ALLOW_PARTY", "false");
    expect(helperTypeAllowed("party")).toBe(false);
    vi.stubEnv("HELPER_ALLOW_PARTY", "yes");
    expect(helperTypeAllowed("party")).toBe(false);
    vi.stubEnv("HELPER_ALLOW_PARTY", "true");
    expect(helperTypeAllowed("party")).toBe(true);
    // the other types do not depend on the setting
    expect(helperTypeAllowed("ngo")).toBe(true);
  });

  it("never allows an unknown type", () => {
    vi.stubEnv("HELPER_ALLOW_PARTY", "true");
    expect(helperTypeAllowed("company")).toBe(false);
    expect(helperTypeAllowed("")).toBe(false);
    expect(helperTypeAllowed(undefined)).toBe(false);
  });
});
