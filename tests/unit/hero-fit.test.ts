import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

const css = read("src/app/globals.css");
const page = read("src/app/[locale]/page.tsx");

describe("home hero fits the first screen (M01)", () => {
  it("defines the header height once as a CSS variable (4rem bar + 1px border)", () => {
    expect(css).toMatch(/--header-h:\s*calc\(4rem \+ 1px\);/);
  });

  it("gives the hero a min-height from the screen height minus the header, with a vh fallback and svh", () => {
    const block = css.match(/\.hero-fit\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(block).toMatch(/min-height:\s*calc\(100vh - var\(--header-h\)\);/);
    expect(block).toMatch(/min-height:\s*calc\(100svh - var\(--header-h\)\);/);
    // vh comes first so browsers with svh override it
    expect(block.indexOf("100vh")).toBeLessThan(block.indexOf("100svh"));
    // min-height only: a fixed height would clip tall content
    expect(block).not.toMatch(/(^|[\s;])height:/);
  });

  it("shrinks the heading and the spacing on short screens", () => {
    expect(css).toMatch(/\.hero-title\s*\{[^}]*clamp\(2\.25rem, min\(8\.5vw, 10svh\), 5\.5rem\)/);
    expect(css).toMatch(/\[dir="rtl"\] \.hero-title\s*\{[^}]*clamp\(2rem, min\(6vw, 8svh\), 3\.75rem\)/);
    expect(css).toMatch(/@media \(max-height: 760px\)/);
  });

  it("limits the map card so it never makes the hero taller than the screen on desktop", () => {
    expect(css).toMatch(/\.hero-map-fit\s*\{[^}]*svh[^}]*var\(--header-h\)/);
  });

  it("uses the hero classes in the home page and centers the content", () => {
    const hero = page.slice(page.indexOf("Hero */}"), page.indexOf("Stats */}"));
    expect(hero).toContain("hero-fit");
    expect(hero).toContain("items-center");
    expect(hero).toContain("hero-inner");
    expect(hero).toContain("hero-title");
    expect(hero).toContain("hero-map-fit");
  });

  it("keeps the fade-up animations motion-safe and the header file untouched", () => {
    const hero = page.slice(page.indexOf("Hero */}"), page.indexOf("Stats */}"));
    const animated = hero.match(/[\w:-]*animate-fade-up/g) ?? [];
    expect(animated.length).toBeGreaterThanOrEqual(5);
    for (const token of animated) expect(token.startsWith("motion-safe:")).toBe(true);
    expect(read("src/components/layout/Navbar.tsx")).toContain("h-16");
  });
});
