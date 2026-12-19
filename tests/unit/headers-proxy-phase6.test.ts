// Final touch, phase 6: browser protection headers and the language proxy.
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { proxy, config } from "@/proxy";

async function loadHeaders() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcd1234.supabase.co");
  const config = (await import("../../next.config")).default;
  const rules = await config.headers!();
  const all = rules.find((r) => r.source === "/:path*")!.headers;
  vi.unstubAllEnvs();
  return (name: string) => all.find((h) => h.key.toLowerCase() === name.toLowerCase())?.value ?? "";
}

describe("security headers (next.config.ts)", () => {
  it("keeps the camera and location the report form needs and switches off the rest", async () => {
    const policy = (await loadHeaders())("Permissions-Policy");
    expect(policy).toContain("camera=(self)");
    expect(policy).toContain("geolocation=(self)");
    for (const off of ["microphone=()", "payment=()", "usb=()", "bluetooth=()", "serial=()", "hid=()", "midi=()", "browsing-topics=()"]) {
      expect(policy).toContain(off);
    }
  });

  it("isolates the window and blocks cross-domain policy files", async () => {
    const header = await loadHeaders();
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(header("X-Permitted-Cross-Domain-Policies")).toBe("none");
  });

  it("still has the CSP basics (frame, object, base, form) and does not allow the script wildcard", async () => {
    const csp = (await loadHeaders())("Content-Security-Policy");
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) expect(csp).toContain(d);
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(csp).not.toMatch(/script-src[^;]*\*/);
  });
});

describe("language proxy", () => {
  const call = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`http://localhost${path}`, { headers }));

  it("redirects a path without a language, keeps the query, and never leaves the site", () => {
    const res = call("/report?x=1", { "accept-language": "ur-PK,ur;q=0.9" });
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin).toBe("http://localhost");
    expect(location.pathname).toBe("/ur/report");
    expect(location.search).toBe("?x=1");
    for (const evil of ["//evil.example/x", "/\\evil.example", "///evil.example"]) {
      expect(new URL(call(evil).headers.get("location")!).origin).toBe("http://localhost");
    }
  });

  it("the redirect is never cached and says what it depends on", () => {
    const res = call("/feed");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("vary")).toContain("Accept-Language");
    expect(res.headers.get("vary")).toContain("Cookie");
  });

  it("ignores an unknown language cookie value", () => {
    const res = call("/feed", { cookie: "NEXT_LOCALE=../../evil" });
    expect(new URL(res.headers.get("location")!).pathname).toBe("/en/feed");
  });

  it("remembers the language of the URL in a lax cookie", () => {
    const res = call("/ur/feed");
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("NEXT_LOCALE=ur");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
  });

  it("marks that cookie Secure in production", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    const prod = await import("@/proxy");
    const res = prod.proxy(new NextRequest("http://localhost/en/feed"));
    expect((res.headers.get("set-cookie") ?? "").toLowerCase()).toContain("secure");
    vi.unstubAllEnvs();
  });
});

describe("proxy matcher", () => {
  const re = new RegExp(`^${config.matcher[0].replace(/^\//, "/")}$`);
  const touched = (path: string) => re.test(path);

  it("never touches /api, /_next or files with an extension", () => {
    for (const path of ["/api", "/api/complaints", "/api/admin/login", "/_next/static/x.js", "/_next", "/favicon.ico", "/sw.js", "/.well-known/security.txt", "/video/intro.mp4"]) {
      expect(touched(path)).toBe(false);
    }
  });

  it("still gives a language to page paths, also ones that only start with the letters api or _next", () => {
    for (const path of ["/", "/report", "/feed", "/apiary", "/api-docs", "/_nextish", "/ur/feed"]) {
      expect(touched(path)).toBe(true);
    }
  });
});
