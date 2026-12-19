import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HeroMap from "@/components/home/HeroMap";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

const CAPTION = "How a report appears on the map";
const LABELS = { pending: "Published", inProgress: "In progress", resolved: "Resolved" };
const html = renderToStaticMarkup(createElement(HeroMap, { caption: CAPTION, labels: LABELS }));

/** Every class token of every class="..." attribute in the markup. */
function classTokens(markup: string): string[] {
  return [...markup.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean);
}

describe("HeroMap markup", () => {
  it("keeps the figure label and the three status badge labels", () => {
    expect(html).toContain(`<figure class="relative mx-auto w-full max-w-xl" aria-label="${CAPTION}">`);
    for (const label of Object.values(LABELS)) expect(html).toContain(label);
  });

  it("keeps the SVG viewBox (no layout shift) and stays decorative", () => {
    expect(html).toContain('viewBox="0 0 480 340"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("uses the motion-safe: prefix on every hero animation class (intro and live loop)", () => {
    const hero = classTokens(html).filter((t) => t.includes("mek-hero-") || t.includes("mek-live-"));
    expect(hero.length).toBeGreaterThanOrEqual(20);
    for (const token of hero) expect(/^motion-safe:mek-(hero|live)-/.test(token), token).toBe(true);
    // redesign: the map card has no glow behind it any more (no animate-glow-breathe backdrop)
    expect(classTokens(html)).not.toContain("motion-safe:animate-glow-breathe");
  });

  it("covers road, pins, buildings, badges, card lines and floating card", () => {
    const names = new Set(classTokens(html).filter((t) => t.includes("mek-hero-")).map((t) => t.replace("motion-safe:mek-hero-", "")));
    for (const n of ["road", "pop", "ring", "check", "rise", "badge", "float"]) expect(names.has(n)).toBe(true);
    expect(html.match(/mek-hero-rise/g)).toHaveLength(6); // six buildings
    expect(html.match(/mek-hero-badge/g)).toHaveLength(3);
    // the repeating loop (motion-live.css): road glint, pending pin blink, resolved glow, badge turns, skeleton shimmer
    const live = new Set(classTokens(html).filter((t) => t.includes("mek-live-")).map((t) => t.replace("motion-safe:mek-live-", "")));
    for (const n of ["glint", "blink", "glow", "badge", "sweep"]) expect(live.has(n), n).toBe(true);
    expect(html.match(/mek-live-badge/g)).toHaveLength(3);
    expect(html.match(/mek-live-sweep/g)).toHaveLength(2);
  });

  it("pins appear in order pending (0.6 s) -> in progress (1.4 s) -> resolved (2.2 s) and badges follow their pin", () => {
    const delays = (cls: string) =>
      [...html.matchAll(new RegExp(`class="${cls}[^"]*"[^>]*style="--d:(\\d+)ms"`, "g"))].map((m) => Number(m[1]));
    expect(delays("motion-safe:mek-hero-pop")).toEqual([600, 1400, 2200]);
    const badgeDelays = [...html.matchAll(/mek-hero-badge"[^>]*style="--d:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(badgeDelays).toEqual([600, 1400, 2200]);
  });

  it("buildings get growing staggered delays", () => {
    const d = [...html.matchAll(/mek-hero-rise"[^>]*style="--d:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(d).toHaveLength(6);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThan(d[i - 1]);
  });

  it("the static state is complete: the check is fully drawn without animation", () => {
    // base state has dasharray 30 and NO dashoffset, so the check shows when motion is reduced
    expect(html).toMatch(/stroke-dasharray="30"/);
    expect(html).not.toMatch(/stroke-dashoffset/);
  });

  it("live loop: the badges take turns (growing delays, 3 s apart) and start after the intro", () => {
    const d = [...html.matchAll(/mek-live-badge"[^>]*style="--d:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(d).toEqual([2800, 5800, 8800]);
    // the resolved pin glows in the turn of the resolved badge
    expect(html).toMatch(/mek-live-glow"[^>]*style="--d:8800ms"/);
    // a live class never shares an element with an intro class (two animations on one element replace each other)
    for (const [, cls] of html.matchAll(/class="([^"]*)"/g)) {
      expect(cls.includes("mek-live-") && cls.includes("mek-hero-"), cls).toBe(false);
    }
  });

  it("is a server component (no 'use client', no hooks)", () => {
    const src = read("src/components/home/HeroMap.tsx");
    expect(src).not.toMatch(/["']use client["']/);
    expect(src).not.toMatch(/\buse(State|Effect|Ref|LayoutEffect)\b/);
  });
});

describe("hero animations in globals.css", () => {
  const css = read("src/app/globals.css");

  it("defines a @utility and a @keyframes for every class HeroMap uses", () => {
    const used = new Set(classTokens(html).filter((t) => t.includes("mek-hero-")).map((t) => t.replace("motion-safe:", "")));
    expect(used.size).toBeGreaterThan(0);
    for (const cls of used) expect(css).toContain(`@utility ${cls} {`);
    for (const k of ["hero-road-draw", "hero-glint", "hero-pop", "hero-ring", "hero-rise", "hero-badge", "hero-sweep", "hero-float"]) {
      expect(css).toContain(`@keyframes ${k} {`);
    }
  });

  it("animates only transform, opacity and stroke properties (GPU friendly, CLS 0)", () => {
    const blocks = [...css.matchAll(/@keyframes (hero-[a-z-]+) \{([\s\S]*?)\n\}\n/g)];
    expect(blocks.length).toBe(8);
    const allowed = new Set(["opacity", "transform", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity"]);
    for (const [, name, body] of blocks) {
      const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
      expect(props.length, name).toBeGreaterThan(0);
      for (const prop of props) expect(allowed.has(prop), `${name} animates ${prop}`).toBe(true);
    }
  });

  it("reads the per-element delay from --d", () => {
    for (const cls of ["pop", "ring", "check", "rise", "badge", "sweep", "float", "glint"]) {
      const block = css.match(new RegExp(`@utility mek-hero-${cls} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(block, cls).toContain("var(--d");
    }
  });
});

describe("live loop animations in motion-live.css", () => {
  const globals = read("src/app/globals.css");
  const live = read("src/app/motion-live.css");

  it("is imported once from globals.css, right after tailwindcss", () => {
    expect(globals).toMatch(/^@import "tailwindcss";\n@import "\.\/motion-live\.css";\n/);
    expect(globals.match(/motion-live\.css/g)).toHaveLength(1);
  });

  it("defines a @utility and a @keyframes for every mek-live-* class HeroMap uses", () => {
    const used = new Set(classTokens(html).filter((t) => t.includes("mek-live-")).map((t) => t.replace("motion-safe:", "")));
    expect(used.size).toBeGreaterThanOrEqual(5);
    for (const cls of used) {
      expect(live).toContain(`@utility ${cls} {`);
      const keyframes = `live-${cls.replace("mek-live-", "")}`;
      expect(live).toContain(`@keyframes ${keyframes} {`);
      const block = live.match(new RegExp(`@utility ${cls} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(block, cls).toContain(`animation: ${keyframes} `);
      expect(block, cls).toContain("var(--d");
      expect(block, cls).toContain("infinite");
    }
  });

  it("animates only transform, opacity and stroke properties", () => {
    const blocks = [...live.matchAll(/@keyframes (live-[a-z-]+) \{([\s\S]*?)\n\}\n/g)];
    expect(blocks.length).toBe(5);
    const allowed = new Set(["opacity", "transform", "stroke-dashoffset", "stroke-opacity"]);
    for (const [, name, body] of blocks) {
      const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
      expect(props.length, name).toBeGreaterThan(0);
      for (const prop of props) expect(allowed.has(prop), `${name} animates ${prop}`).toBe(true);
    }
  });

  it("uses a calm 9 s cycle (no flashing)", () => {
    for (const [, d] of live.matchAll(/animation: live-[a-z-]+ ([\d.]+)s /g)) expect(Number(d)).toBeGreaterThanOrEqual(8);
  });
});

describe("hero animation timing and reduce motion (masla 1)", () => {
  const globals = read("src/app/globals.css");
  const live = read("src/app/motion-live.css");

  it("pauses everything inside the hero box while the intro video is on screen", () => {
    expect(globals).toMatch(/html\.intro-pending \.hero-map-fit,[\s\S]*?\{[^}]*animation-play-state:\s*paused/);
    // the class name must be the real one used by the intro
    expect(read("src/components/intro/intro-config.ts")).toContain('INTRO_HTML_CLASS = "intro-pending"');
    // the box is wrapped in .hero-map-fit on the Home page
    expect(read("src/app/[locale]/page.tsx")).toContain("hero-map-fit");
  });

  it("gives every intro-animated element a soft fade (opacity only) for reduce motion", () => {
    const tokens = classTokens(html);
    const fade = tokens.filter((t) => t === "mek-reduced-fade").length;
    // 6 buildings + road + 3 pins + check + 3 badges + floating card
    expect(fade).toBe(15);
    expect(globals).toMatch(/@keyframes mek-fade-in \{\s*from \{\s*opacity: 0;\s*\}\s*to \{\s*opacity: 1;\s*\}\s*\}/);
    expect(globals).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.mek-reduced-fade \{[^}]*mek-fade-in 500ms[^}]*!important/);
  });

  it("keeps the loops off in reduce motion and lighter on phones", () => {
    // live loops stay motion-safe only
    for (const token of classTokens(html).filter((t) => t.includes("mek-live-"))) expect(token.startsWith("motion-safe:")).toBe(true);
    expect(live).toMatch(/@media \(max-width: 767px\) \{[\s\S]*?mek-live-sweep[\s\S]*?mek-live-glow[\s\S]*?animation: none/);
  });
});
