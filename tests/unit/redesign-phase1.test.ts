import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Marquee } from "@/components/motion";
import { THEMES, THEME_COLORS, THEME_INLINE_SCRIPT, THEME_STORAGE_KEY, isTheme } from "@/components/layout/theme-config";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const css = read("src/app/globals.css");

/** Token values of one theme: the default (@theme + :root) or a [data-theme] block, on top of the default. */
function tokens(theme: "dark" | "night" | "light"): Record<string, string> {
  const pick = (source: string) => Object.fromEntries([...source.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]));
  const base = pick(css.slice(css.indexOf("@theme {"), css.indexOf("@theme inline")));
  if (theme === "dark") return base;
  const start = css.indexOf(`:root[data-theme="${theme}"] {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return { ...base, ...pick(block) };
}

function luminance(hex: string) {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("redesign phase 1: palette and themes", () => {
  it("uses the 8 palette colours", () => {
    const dark = tokens("dark");
    expect(dark.lime).toBe("#c3ff01");
    expect(dark.bg).toBe("#0c1010");
    expect(dark.ink).toBe("#ffffff");
    expect(dark["surface-1"]).toBe("#141414");
    expect(dark["surface-2"]).toBe("#222222");
    expect(dark.line).toBe("#474743");
    expect(dark.muted).toBe("#8d8d87");
    expect(tokens("light").bg).toBe("#f7ffde");
  });

  it.each(["dark", "night", "light"] as const)("%s: every text colour passes 4.5:1 on its surfaces", (theme) => {
    const t = tokens(theme);
    for (const fg of ["ink", "ink-2", "ink-3", "neon", "danger", "warn"]) {
      for (const bg of ["bg", "surface-1", "surface-2", "surface-3"]) {
        expect(contrast(t[fg], t[bg]), `${theme}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(t["on-lime"], t.lime), `${theme}: text on lime`).toBeGreaterThanOrEqual(4.5);
  });

  it("light never uses lime as text: the accent is olive #4A5F00, lime stays a fill", () => {
    const light = tokens("light");
    expect(light.neon).toBe("#4a5f00");
    expect(light.lime).toBe("#c3ff01");
    expect(contrast(light.lime, light["surface-1"])).toBeLessThan(2);
  });

  it("the three themes are switched by data-theme, night has no grain and no glow", () => {
    expect(css).toContain(':root[data-theme="night"]');
    expect(css).toContain(':root[data-theme="light"]');
    const night = css.slice(css.indexOf(':root[data-theme="night"] {'), css.indexOf("\n}", css.indexOf(':root[data-theme="night"] {')));
    expect(night).toContain("--color-bg: #000000");
    expect(night).toContain("--grain-opacity: 0");
  });

  it("the old neon and old greys are gone from globals.css", () => {
    expect(css).not.toMatch(/#39ff14|57,\s*255,\s*20|#1a1a1a|#00ff41/i);
  });

  it("theme helpers: three themes, a before-paint script that is safe without storage", () => {
    expect([...THEMES]).toEqual(["dark", "night", "light"]);
    expect(isTheme("night")).toBe(true);
    expect(isTheme("blue")).toBe(false);
    expect(THEME_COLORS.dark).toBe("#0C1010");
    expect(THEME_INLINE_SCRIPT).toContain(THEME_STORAGE_KEY);
    expect(THEME_INLINE_SCRIPT).toContain("try{");
    expect(() => new Function(THEME_INLINE_SCRIPT)).not.toThrow();
    const layout = read("src/app/[locale]/layout.tsx");
    expect(layout).toContain("THEME_INLINE_SCRIPT");
    expect(layout).toContain('id="theme-inline"');
  });

  it("theme texts exist in both languages with the same keys", () => {
    expect(Object.keys(en.theme).sort()).toEqual(Object.keys(ur.theme).sort());
  });
});

describe("redesign phase 1: components and motion", () => {
  it("Marquee repeats its items once, hides the repeat from screen readers and keeps it out of the tab order", () => {
    const out = renderToStaticMarkup(createElement(Marquee, { label: "Latest" } as ComponentProps<typeof Marquee>, createElement("a", { href: "/x" }, "one")));
    expect(out.match(/href="\/x"/g)?.length).toBe(2);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("inert");
    expect(out).toContain('aria-label="Latest"');
  });

  it("motion only uses transform and opacity (no layout properties in the new keyframes)", () => {
    for (const name of ["marquee", "marquee-rtl", "skeleton-sweep", "skeleton-sweep-rtl", "toast-progress"]) {
      const start = css.indexOf(`@keyframes ${name} {`);
      expect(start, name).toBeGreaterThan(-1);
      const body = css.slice(start, css.indexOf("\n  }\n", start) > -1 && name === "toast-progress" ? css.indexOf("\n  }\n", start) + 5 : css.indexOf("\n}\n", start));
      expect(body, name).not.toMatch(/\b(width|height|left|right|top|margin|padding)\s*:/);
    }
  });

  it("the new components and files contain no hard-coded old neon or rgba colours", () => {
    for (const file of [
      "src/components/ui/Button.tsx",
      "src/components/ui/Card.tsx",
      "src/components/ui/Badge.tsx",
      "src/components/ui/Input.tsx",
      "src/components/ui/Modal.tsx",
      "src/components/dashboard/Toast.tsx",
      "src/components/layout/ThemeToggle.tsx",
      "src/components/layout/Logo.tsx",
      "src/components/motion/Marquee.tsx",
      "src/app/motion-live.css",
    ]) {
      expect(read(file), file).not.toMatch(/#39ff14|57,\s*255,\s*20|#1a1a1a|#00ff41|rgba\(/i);
    }
  });

  it("the Bricolage font and its licence are in src/app/fonts", () => {
    expect(existsSync(path.join(root, "src/app/fonts/BricolageGrotesque-latin-wght.woff2"))).toBe(true);
    expect(existsSync(path.join(root, "src/app/fonts/LICENSE-BricolageGrotesque.txt"))).toBe(true);
  });
});
