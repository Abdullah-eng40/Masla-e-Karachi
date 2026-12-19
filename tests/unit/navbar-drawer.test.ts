import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(path.join(process.cwd(), "src/components/layout/Navbar.tsx"), "utf8");

describe("mobile drawer", () => {
  it("renders through a portal so the blurred header cannot clip it", () => {
    expect(src).toContain('import { createPortal } from "react-dom"');
    const portalStart = src.indexOf("createPortal(");
    const fixedAt = src.indexOf("fixed inset-0");
    expect(portalStart).toBeGreaterThan(-1);
    expect(fixedAt).toBeGreaterThan(portalStart);
    expect(src).toContain("document.body");
  });

  it("keeps dialog semantics, Escape and closes on resize to desktop", () => {
    expect(src).toContain("aria-modal");
    expect(src).toContain('"Escape"');
    expect(src).toContain("(min-width: 1024px)");
  });

  it("slides in from the end edge and holds the language and theme switches (a phone has no top-bar room for them)", () => {
    expect(src).toContain("end-0");
    const drawerPart = src.slice(src.indexOf("createPortal("));
    // redesign phase 2a: the phone drawer is the "More" menu, so the switches live in it
    expect(drawerPart).toContain("<LanguageSwitcher");
    expect(drawerPart).toContain('<ThemeToggle variant="segmented"');
  });
});

describe("hamburger menu always opens (masla 2)", () => {
  const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  const intro = readFileSync(path.join(process.cwd(), "src/components/intro/IntroSplash.tsx"), "utf8");
  const sw = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");

  it("has a proper button, closes every way and unlocks the page", () => {
    expect(src).toContain('type="button"');
    expect(src).toContain("aria-expanded={open}");
    expect(src).toContain('aria-controls="mobile-drawer"');
    expect(src).toContain("document.body.style.overflow = previousOverflow");
    expect(src).toContain("onClick={() => setOpen(false)}");
    // clears the pending close timer on unmount
    expect(src).toMatch(/window\.clearTimeout\(closeTimer\.current\)/);
  });

  it("sits above everything and does not depend on the animation to be visible", () => {
    expect(src).toContain("z-[60]");
    expect(src).toContain("data-settled");
    expect(css).toMatch(/\[data-settled="true"\] \.drawer-panel,[\s\S]*?animation: none/);
    // items never start invisible
    const itemKeyframes = css.slice(css.indexOf("@keyframes drawer-item-in {"), css.indexOf("@keyframes drawer-item-in-rtl"));
    expect(itemKeyframes).not.toContain("opacity");
    // reduce motion: no animation, drawer still opens
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.drawer-panel,[\s\S]*?animation: none/);
  });

  it("the intro can never leave the page inert", () => {
    expect(intro).toMatch(/INTRO_MAX_MS = \d+/);
    expect(intro).toContain("window.setTimeout(finish, INTRO_MAX_MS)");
    // cleanup releases the shell
    expect(intro).toMatch(/liveShell\.inert = false/);
  });

  it("service worker is v3 and deletes old caches on activate", () => {
    expect(sw).toMatch(/const VERSION = "v[3-9]\d*";/); // v3 (masla 2), v4 (masla 6A)...
    expect(sw).toContain("caches.delete");
    expect(sw).toMatch(/n !== STATIC_CACHE/);
  });
});
