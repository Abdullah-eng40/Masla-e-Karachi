import { afterEach, describe, expect, it, vi } from "vitest";
import { getClientIp, hashIp, isUnknownIp, UNKNOWN_IP } from "@/lib/tracking-code";

const h = (headers: Record<string, string>) => new Headers(headers);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getClientIp in production (only x-vercel-forwarded-for is trusted)", () => {
  it("uses the Vercel header", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(getClientIp(h({ "x-vercel-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("ignores x-forwarded-for and x-real-ip, which a visitor can write himself", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9" }))).toBe(UNKNOWN_IP);
    expect(getClientIp(h({ "x-real-ip": "203.0.113.20" }))).toBe(UNKNOWN_IP);
  });

  it("does not let a spoofed header override the Vercel one", () => {
    vi.stubEnv("NODE_ENV", "production");
    const ip = getClientIp(h({ "x-vercel-forwarded-for": "198.51.100.7", "x-forwarded-for": "203.0.113.9" }));
    expect(ip).toBe("198.51.100.7");
  });

  it("a visitor cannot pick a new bucket by changing a spoofed header", () => {
    vi.stubEnv("NODE_ENV", "production");
    const a = hashIp(getClientIp(h({ "x-forwarded-for": "203.0.113.1" })));
    const b = hashIp(getClientIp(h({ "x-forwarded-for": "203.0.113.2" })));
    expect(a).toBe(b);
  });

  it("missing or invalid Vercel header gives the 'unknown' bucket, never 0.0.0.0", () => {
    vi.stubEnv("NODE_ENV", "production");
    const cases: Record<string, string>[] = [{}, { "x-vercel-forwarded-for": "not-an-ip" }];
    for (const headers of cases) {
      const ip = getClientIp(h(headers));
      expect(ip).toBe("unknown");
      expect(isUnknownIp(ip)).toBe(true);
    }
    expect(hashIp(UNKNOWN_IP)).not.toBe(hashIp("0.0.0.0"));
  });

  it("a real visitor is not 'unknown'", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isUnknownIp(getClientIp(h({ "x-vercel-forwarded-for": "2001:db8::1" })))).toBe(false);
  });
});

describe("getClientIp in development / tests", () => {
  it("still accepts x-forwarded-for so local testing can use different visitors", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
  });
});

describe("getClientIp with the optional TRUSTED_IP_HEADER (hosting outside Vercel)", () => {
  it("uses only the configured header", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUSTED_IP_HEADER", "CF-Connecting-IP");
    expect(getClientIp(h({ "cf-connecting-ip": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("ignores the Vercel header and x-forwarded-for when a trusted header is set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUSTED_IP_HEADER", "x-real-ip");
    const ip = getClientIp(h({ "x-vercel-forwarded-for": "203.0.113.1", "x-forwarded-for": "203.0.113.2", "x-real-ip": "198.51.100.9" }));
    expect(ip).toBe("198.51.100.9");
  });

  it("missing or invalid value in the configured header gives the unknown bucket", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUSTED_IP_HEADER", "cf-connecting-ip");
    expect(getClientIp(h({ "x-forwarded-for": "203.0.113.2" }))).toBe(UNKNOWN_IP);
    expect(getClientIp(h({ "cf-connecting-ip": "not-an-ip" }))).toBe(UNKNOWN_IP);
  });

  it("refuses x-forwarded-for and bad names: default secure behaviour stays", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const bad of ["x-forwarded-for", "bad name", "a:b", " "]) {
      vi.stubEnv("TRUSTED_IP_HEADER", bad);
      expect(getClientIp(h({ "x-forwarded-for": "203.0.113.2" }))).toBe(UNKNOWN_IP);
      expect(getClientIp(h({ "x-vercel-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
    }
  });

  it("empty setting keeps the default (Vercel header only)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUSTED_IP_HEADER", "");
    expect(getClientIp(h({ "x-vercel-forwarded-for": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(getClientIp(h({ "cf-connecting-ip": "198.51.100.8" }))).toBe(UNKNOWN_IP);
  });
});

describe("unknown-IP warning (one per server instance, production only)", () => {
  // The warning flag lives in the module, so each test loads a fresh copy of it.
  async function fresh() {
    vi.resetModules();
    return import("@/lib/tracking-code");
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns exactly once in production when no trusted header is present", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get, UNKNOWN_IP: unknown } = await fresh();
    expect(get(h({}))).toBe(unknown);
    expect(get(h({ "x-forwarded-for": "203.0.113.9" }))).toBe(unknown);
    expect(get(h({ "x-vercel-forwarded-for": "not-an-ip" }))).toBe(unknown);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("TRUSTED_IP_HEADER");
  });

  it("names TRUSTED_IP_HEADER and Vercel so the fix is clear", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get } = await fresh();
    get(h({}));
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain("TRUSTED_IP_HEADER");
    expect(message).toContain("Vercel");
  });

  it("also warns (once) when the configured trusted header is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUSTED_IP_HEADER", "cf-connecting-ip");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get } = await fresh();
    get(h({}));
    get(h({ "cf-connecting-ip": "not-an-ip" }));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("never warns when the IP is known", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get } = await fresh();
    get(h({ "x-vercel-forwarded-for": "198.51.100.7" }));
    expect(warn).not.toHaveBeenCalled();
  });

  it("never warns in development or tests, even without any header", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get } = await fresh();
    get(h({}));
    vi.stubEnv("NODE_ENV", "test");
    get(h({}));
    expect(warn).not.toHaveBeenCalled();
  });

  it("the message contains no IP address and no header value", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getClientIp: get } = await fresh();
    get(h({ "x-forwarded-for": "203.0.113.77", "x-real-ip": "203.0.113.78", "x-vercel-forwarded-for": "garbage-value-xyz" }));
    const message = warn.mock.calls.map((c) => c.join(" ")).join(" ");
    expect(message).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/);
    expect(message).not.toContain("garbage-value-xyz");
    expect(message).not.toContain("203.0.113");
  });
});
