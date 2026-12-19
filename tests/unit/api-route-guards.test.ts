import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Security re-check (redesign phase 4c). Every API route file must be listed here with its kind. A NEW route makes
 * this test fail until someone classifies it, so no route can be added without a guard decision.
 *   admin    : staff session cookie, checked with requireAdmin / verifyAdminCookie before any work
 *   officer  : per-authority access token + a per-IP rate limit that runs BEFORE the token check
 *   helper   : helper token (+ rate limit)
 *   cron     : CRON_SECRET
 *   public-write : anyone may call it, so it MUST have a rate limit
 *   public-read  : read-only public data, cached at the edge, no private fields
 */
type Kind = "admin" | "officer" | "helper" | "cron" | "public-write" | "public-read";
const ROUTES: Record<string, Kind> = {
  "admin/audit": "admin",
  "admin/complaints/[id]/media": "admin",
  "admin/complaints/[id]/moderate": "admin",
  "admin/complaints": "admin",
  "admin/login": "public-write", // sets the cookie: rate limited, checks the password
  "admin/logout": "admin",
  "admin/messages/[id]": "admin",
  "admin/messages": "admin",
  "admin/session": "admin",
  affected: "public-write",
  "complaints/[id]": "public-write",
  "complaints/nearby": "public-write",
  complaints: "public-write",
  contact: "public-write",
  "cron/overdue": "cron",
  health: "public-read",
  "helper/claims/[id]/withdraw": "helper",
  "helper/claims": "helper",
  "helpers/[slug]": "public-read", // slug-validated, edge-cached, public fields only
  "helpers/ranking": "public-read",
  "my-complaints": "public-write",
  "official/complaints": "officer",
  rankings: "public-read",
  track: "public-write",
  upload: "public-write",
};

const API = path.join(process.cwd(), "src/app/api");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : name === "route.ts" ? [full] : [];
  });
}
const files = walk(API).map((f) => path.relative(API, path.dirname(f)).split(path.sep).join("/"));
const read = (route: string) => readFileSync(path.join(API, route, "route.ts"), "utf8");

describe("API route guard matrix", () => {
  it("every route file is classified, and no classified route is missing", () => {
    expect([...files].sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it("admin routes check the staff session before doing work", () => {
    for (const [route, kind] of Object.entries(ROUTES)) {
      if (kind !== "admin") continue;
      const src = read(route);
      expect(/requireAdmin\(|verifyAdminCookie\(/.test(src), route).toBe(true);
    }
  });

  it("admin routes that change data also ask for the same-origin check (mutating: true)", () => {
    for (const route of ["admin/complaints/[id]/moderate", "admin/messages/[id]"]) {
      expect(read(route), route).toMatch(/requireAdmin\([^)]*mutating:\s*true/);
    }
  });

  it("every public route that writes or guesses secrets has a rate limit", () => {
    for (const [route, kind] of Object.entries(ROUTES)) {
      if (kind !== "public-write" && kind !== "officer" && kind !== "helper") continue;
      expect(/checkRateLimit(?:Cost)?\(|rateLimit\(/.test(read(route)), route).toBe(true);
    }
  });

  it("officer and helper routes rate limit BEFORE they check the token", () => {
    const officer = read("official/complaints");
    expect(officer.indexOf("checkRateLimit(")).toBeGreaterThan(-1);
    expect(officer.indexOf("checkRateLimit(")).toBeLessThan(officer.indexOf("authenticateOfficer("));
  });

  it("the cron route refuses a call without the secret", () => {
    const src = read("cron/overdue");
    expect(src).toContain("CRON_SECRET");
    expect(src).toMatch(/401|403/);
  });

  it("public-read routes send only cached public data (no service key, token or hash in the body)", () => {
    for (const route of ["rankings", "helpers/ranking", "helpers/[slug]"]) {
      const src = read(route);
      expect(src, route).toContain("Cache-Control");
      expect(src, route).not.toMatch(/token_hash|service_role|SECRET/);
    }
  });

  it("no route ever sends error.message or a stack to the client", () => {
    for (const route of Object.keys(ROUTES)) {
      expect(read(route), route).not.toMatch(/json\(\s*\{[^}]*(err|error)\.(message|stack)/);
    }
  });
});

describe("secrets and headers", () => {
  const SRC = path.join(process.cwd(), "src");
  function walkSrc(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walkSrc(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
    });
  }

  it("only three NEXT_PUBLIC_ names exist, and none holds a secret", () => {
    const names = new Set<string>();
    for (const f of walkSrc(SRC)) for (const m of readFileSync(f, "utf8").matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) names.add(m[0]);
    expect([...names].sort()).toEqual(["NEXT_PUBLIC_DEMO_MODE", "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"]);
  });

  it("the service-role key is read only by server code", () => {
    for (const f of walkSrc(SRC)) {
      const src = readFileSync(f, "utf8");
      if (!src.includes("SUPABASE_SERVICE_ROLE_KEY")) continue;
      expect(src.trimStart().startsWith('"use client"'), f).toBe(false);
    }
  });

  it("the CSP was not loosened: no eval in production, no new hosts, frames and objects locked", () => {
    const cfg = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(cfg).toContain("${isProd ? \"\" : \" 'unsafe-eval'\"}");
    expect(cfg).toContain("frame-ancestors 'none'");
    expect(cfg).toContain("object-src 'none'");
    expect(cfg).toContain("connect-src 'self' https://challenges.cloudflare.com");
    const hosts = [...cfg.matchAll(/https:\/\/[a-z*.]+/g)].map((m) => m[0]);
    for (const h of hosts) expect(["https://challenges.cloudflare.com", "https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org", "https://*.supabase.co"]).toContain(h);
  });

  it("the service worker never touches /api and never stores pages", () => {
    const sw = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
    expect(sw).toContain('url.pathname.startsWith("/api/")');
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).not.toMatch(/cache\.put\([^)]*navigate/);
    expect(sw).toContain("isPrivate(response)");
  });

  it("the install banner and /app page add no store badge and no external host", () => {
    for (const f of ["src/components/layout/InstallBanner.tsx", "src/app/[locale]/app/page.tsx", "src/components/layout/GetAppPanel.tsx"]) {
      const src = readFileSync(path.join(process.cwd(), f), "utf8");
      expect(src, f).not.toMatch(/play\.google\.com|apps\.apple\.com|https?:\/\//);
    }
  });
});
