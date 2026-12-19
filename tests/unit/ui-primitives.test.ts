import { createElement } from "react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge, Button, Card, Input, buttonSizes, buttonVariants } from "@/components/ui";

const css = readFileSync("src/app/globals.css", "utf8");
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("Card variants (T23)", () => {
  it("defaults to flat with no neon glow, with no props required", () => {
    const out = html(createElement(Card, null, "x"));
    expect(out).toContain("card-flat");
    expect(out).not.toContain("card-highlight");
    expect(out).not.toContain("card-raised");
  });

  it("renders raised and highlight variants; only highlight is the neon one", () => {
    expect(html(createElement(Card, { variant: "raised" }))).toContain("card-raised");
    expect(html(createElement(Card, { variant: "highlight" }))).toContain("card-highlight");
  });

  it("keeps accent and interactive props working", () => {
    const out = html(createElement(Card, { accent: "red", interactive: true }));
    expect(out).toContain("before:bg-danger");
    expect(out).toContain("hover-lift");
  });

  it("renders the filled variant (no border, one surface step lighter)", () => {
    expect(html(createElement(Card, { variant: "filled" }))).toContain("card-filled");
  });

  it("CSS: only .card-highlight has a lime border/edge; flat, filled and raised do not", () => {
    const block = (sel: string) => css.slice(css.indexOf(sel), css.indexOf("}", css.indexOf(sel)));
    expect(block(".card-highlight {")).toContain("var(--color-neon)");
    expect(block(".card-highlight {")).toContain("--glow-soft");
    for (const sel of [".card-flat {", ".card-filled {", ".card-raised {"]) {
      expect(block(sel)).not.toMatch(/neon|lime|glow/);
    }
  });
});

describe("Button (T23)", () => {
  it("every size has a 44px (min-h-11) touch target", () => {
    for (const size of Object.values(buttonSizes)) expect(size).toMatch(/min-h-(11|13)/);
    expect(html(createElement(Button, null, "Go"))).toContain("min-h-11");
  });

  it("has primary, secondary, ghost; old outline/action names still work", () => {
    expect(buttonVariants.primary).toContain("bg-lime");
    expect(buttonVariants.primary).toContain("text-on-lime");
    expect(buttonVariants.action).toBe(buttonVariants.primary);
    expect(buttonVariants.secondary).toBe(buttonVariants.outline);
    expect(buttonVariants.ghost).toContain("bg-transparent");
    // outline fills with lime on hover
    expect(buttonVariants.secondary).toContain("hover:bg-lime");
  });

  it("has a visible focus ring and a pressed state", () => {
    const out = html(createElement(Button, null, "Go"));
    expect(out).toContain("focus-visible:outline-neon");
    expect(buttonVariants.primary).toContain("active:");
  });

  it("loading disables the button and sets aria-busy", () => {
    const out = html(createElement(Button, { loading: true }, "Go"));
    expect(out).toContain("disabled");
    expect(out).toContain('aria-busy="true"');
  });
});

describe("Badge and Input (T23)", () => {
  it("Badge uses the shared pill radius and respects reduced motion", () => {
    const out = html(createElement(Badge, { variant: "inProgress" }, "Doing"));
    expect(out).toContain("rounded-[var(--radius-pill)]");
    expect(out).toContain("motion-safe:animate-pulse");
  });

  it("Input uses the 12px radius token, a readable placeholder and an error style", () => {
    const ok = html(createElement(Input, { label: "Name" }));
    expect(ok).toContain("rounded-[var(--radius-input)]");
    expect(ok).toContain("placeholder:text-ink-3");
    const bad = html(createElement(Input, { label: "Name", error: "Required" }));
    expect(bad).toContain('aria-invalid="true"');
    expect(bad).toContain("border-danger");
  });
});

describe("globals.css tokens (T23)", () => {
  it("defines the spacing scale and radius family", () => {
    for (const px of [4, 8, 12, 16, 24, 32, 48, 72, 96]) expect(css).toContain(`${px}px;`);
    // mixed corners (redesign): 6 / 14 / 28
    expect(css).toMatch(/--radius-chip:\s*6px/);
    expect(css).toMatch(/--radius-input:\s*14px/);
    expect(css).toMatch(/--radius-card:\s*14px/);
    expect(css).toMatch(/--radius-panel:\s*28px/);
  });

  it("uses clamp() headings, body line-height 1.6 and Urdu 2 with no letter-spacing", () => {
    expect(css).toMatch(/--text-h1:\s*clamp\(/);
    expect(css).toMatch(/--leading-body:\s*1\.6/);
    expect(css).toMatch(/--leading-urdu:\s*2;/);
    expect(css).toMatch(/\[dir="rtl"\] \.heading-3,[^{]*\{[^}]*letter-spacing: 0/);
  });

  it("has section rhythm utilities and keeps the reduced-motion rule", () => {
    for (const c of [".section-y {", ".section-y-tight {", ".section-y-loose {"]) expect(css).toContain(c);
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
