import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("T14 speed settings", () => {
  it("intro video preloads fully (masla 4: the files are now only ~90-270 KB), keeps its poster and the 12 s safety timeout", () => {
    const src = read("src/components/intro/IntroSplash.tsx");
    expect(src).toContain('preload="auto"');
    expect(src).not.toContain('preload="metadata"');
    expect(src).toContain("poster={source.poster}");
    expect(read("src/components/intro/intro-config.ts")).toContain("INTRO_START_TIMEOUT_MS = 12000");
  });

  it("Nastaliq is not preloaded on every page, Latin fonts keep display swap", () => {
    const src = read("src/app/[locale]/layout.tsx");
    const nastaliq = src.slice(src.indexOf("const notoNastaliq"), src.indexOf("export const viewport"));
    expect(nastaliq).toContain("preload: false");
    // Geist, Geist Mono, Noto Nastaliq and the display font Bricolage Grotesque (redesign phase 1a)
    expect(src.match(/display: "swap"/g)?.length).toBe(4);
    const bricolage = src.slice(src.indexOf("const bricolage"), src.indexOf("const geistSans"));
    expect(bricolage).not.toContain("preload: false"); // it is on the first screen
    expect(bricolage).toContain('adjustFontFallback: "Arial"');
  });

  it("images use avif + webp", () => {
    expect(nextConfig.images?.formats).toEqual(["image/avif", "image/webp"]);
  });

  it("security headers and CSP are intact, icons get a 30 day cache, videos stay immutable", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!.headers.map((h) => h.key);
    for (const key of ["Content-Security-Policy", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) {
      expect(all).toContain(key);
    }
    const csp = rules.find((r) => r.source === "/:path*")!.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    for (const part of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(csp).toContain(part);
    }
    expect(csp).not.toMatch(/script-src[^;]*\*(?!\.)/);
    const cache = (source: string) => rules.find((r) => r.source === source)?.headers.find((h) => h.key === "Cache-Control")?.value;
    expect(cache("/icons/:path*")).toBe("public, max-age=2592000");
    expect(cache("/video/:path*")).toBe("public, max-age=31536000, immutable");
    expect(cache("/sw.js")).toContain("no-store");
  });

  it("Leaflet JS is imported lazily (in an effect) and the map shows a skeleton while it loads", () => {
    const map = read("src/app/[locale]/map/ComplaintsMap.tsx");
    expect(map).toContain('import("leaflet")');
    expect(map).toContain("skeleton");
    expect(read("src/app/[locale]/map/loading.tsx")).toContain("Skeleton");
  });
});
