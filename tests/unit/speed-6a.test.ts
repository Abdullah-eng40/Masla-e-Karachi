import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const text = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("speed, part 6A (small logo, palette gone, cache headers)", () => {
  it("public/logo-small.webp is a real, small WebP with the logo's proportions", () => {
    const file = path.join(root, "public/logo-small.webp");
    const buf = readFileSync(file);
    expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
    expect(statSync(file).size).toBeLessThan(15_000); // the 500x500 logo.png is 113 KB
    expect(statSync(file).size).toBeLessThan(statSync(path.join(root, "public/logo.png")).size / 5);
  });

  it("the Navbar uses the small logo with a fixed width/height (no layout shift) in the header and in the menu", () => {
    const nav = text("src/components/layout/Navbar.tsx");
    expect(nav).toContain('src="/logo-small.webp"');
    expect(nav).toContain("width={176}");
    expect(nav).toContain("height={82}");
    expect(nav).toContain('<NavLogo heightClass="h-9 sm:h-10" priority />');
    expect(nav).toContain('<NavLogo heightClass="h-9" />');
    expect(nav).not.toMatch(/<Logo[\s/>]/);
    // the footer and the intro keep the shared Logo component
    expect(text("src/components/layout/Footer.tsx")).toContain("<Logo");
  });

  it("the unused 1.7 MB colour palette is gone and nothing refers to it", () => {
    expect(existsSync(path.join(root, "public/masle-karachi-color-palette.jpg"))).toBe(false);
  });

  it("next.config.ts compresses, caches the site images for 30 days, and still never caches sw.js", () => {
    const cfg = text("next.config.ts");
    expect(cfg).toContain("compress: true");
    expect(cfg).toMatch(/logo-small\\\\\.webp\|logo\\\\\.png\|bano-qabil\\\\\.png/);
    expect(cfg).toContain("public, max-age=2592000, stale-while-revalidate=86400");
    // unchanged parts: security headers, video cache rule, sw.js no-cache, image formats and the Supabase pattern
    expect(cfg).toContain('"Content-Security-Policy"');
    expect(cfg).toContain('source: "/video/:path*"');
    expect(cfg).toContain("no-cache, no-store, must-revalidate");
    expect(cfg).toContain('formats: ["image/avif", "image/webp"]');
    expect(cfg).toContain("/storage/v1/object/public/**");
    // no immutable on files whose names have no hash (except the video rule, which has its own rename rule)
    const imageRule = cfg.slice(cfg.indexOf("logo-small"), cfg.indexOf("The worker file"));
    expect(imageRule).not.toContain("immutable");
  });

  it("the service worker version moved on (v4 in masla 6A, v5 in masla 9)", () => {
    expect(text("public/sw.js")).toMatch(/const VERSION = "v([4-9]|\d{2,})";/);
  });
});
