import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "@/lib/turnstile";

const original = { ...process.env };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...original };
  vi.unstubAllGlobals();
});

function stubFetch(impl: () => Promise<unknown>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("verifyTurnstile", () => {
  it("without a secret key: allowed in development, refused in production", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    vi.stubEnv("NODE_ENV", "development");
    expect(await verifyTurnstile("t", "1.2.3.4")).toBe("ok");
    vi.stubEnv("NODE_ENV", "production");
    expect(await verifyTurnstile("t", "1.2.3.4")).toBe("not_configured");
  });

  it("refuses a missing or oversized token without calling Cloudflare", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const fetchMock = stubFetch(async () => new Response("{}"));
    expect(await verifyTurnstile(undefined, "1.2.3.4")).toBe("failed");
    expect(await verifyTurnstile("", "1.2.3.4")).toBe("failed");
    expect(await verifyTurnstile("x".repeat(3000), "1.2.3.4")).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts only when Cloudflare says success: true", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    stubFetch(async () => new Response(JSON.stringify({ success: true })));
    expect(await verifyTurnstile("token", "1.2.3.4")).toBe("ok");
    stubFetch(async () => new Response(JSON.stringify({ success: false })));
    expect(await verifyTurnstile("token", "1.2.3.4")).toBe("failed");
  });

  it("fails closed when Cloudflare is unreachable or answers with an error", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    stubFetch(async () => {
      throw new Error("network down");
    });
    expect(await verifyTurnstile("token", "1.2.3.4")).toBe("unavailable");
    stubFetch(async () => new Response("oops", { status: 500 }));
    expect(await verifyTurnstile("token", "1.2.3.4")).toBe("unavailable");
  });
});
