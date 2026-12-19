import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TrackIdlePanel from "../../src/app/[locale]/track/TrackIdlePanel";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

const PROPS = {
  title: "Your report status will appear here",
  body: "Enter a tracking code to see where your complaint stands.",
  stageLabels: ["Reported", "In progress", "Resolved"] as [string, string, string],
};
const html = renderToStaticMarkup(createElement(TrackIdlePanel, PROPS));

/** Every class token of every class="..." attribute in the markup. */
const classTokens = (markup: string) => [...markup.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean);

describe("TrackIdlePanel markup", () => {
  it("shows the title, the body and the three stage labels unchanged", () => {
    expect(html).toContain(PROPS.title);
    expect(html).toContain(PROPS.body);
    for (const label of PROPS.stageLabels) expect(html).toContain(label);
  });

  it("keeps the title and body readable (not hidden) while the decoration is aria-hidden", () => {
    const readable = html.replace(/<div[^>]*aria-hidden="true"[^>]*>(?:(?!<\/div>)[\s\S])*<\/div>/g, "");
    expect(readable).toContain(PROPS.title);
    expect(readable).toContain(PROPS.body);
    // glow, radar and stage rail are decorative
    expect(html.match(/aria-hidden="true"/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html).toMatch(/<div class="relative w-full max-w-md" aria-hidden="true">/);
  });

  it("uses the motion-safe: prefix on every animation class", () => {
    const animated = classTokens(html).filter((t) => t.includes("mek-live-") || t.includes("animate-"));
    expect(animated.length).toBe(12); // 3 breathing rings + 3 pulse rings + sweep + 3 dots + 2 lines
    for (const token of animated) expect(token.startsWith("motion-safe:"), token).toBe(true);
  });

  it("draws three pulse rings with staggered delays, three stage dots and two lines", () => {
    const delays = [...html.matchAll(/mek-live-track-ring"[^>]*style="--d:(\d+)ms"/g)].map((m) => Number(m[1]));
    expect(delays).toEqual([0, 800, 1600]);
    expect(html.match(/mek-live-track-sweep/g)).toHaveLength(1);
    for (const n of [1, 2, 3]) expect(html.match(new RegExp(`mek-live-track-dot-${n}"`, "g")), `dot ${n}`).toHaveLength(1);
    for (const n of [1, 2]) expect(html.match(new RegExp(`mek-live-track-line-${n}"`, "g")), `line ${n}`).toHaveLength(1);
  });

  it("has no random values or dates (no hydration risk)", () => {
    expect(html).toBe(renderToStaticMarkup(createElement(TrackIdlePanel, PROPS)));
    const src = read("src/app/[locale]/track/TrackIdlePanel.tsx");
    expect(src).not.toMatch(/Math\.random|Date\.now|new Date|crypto\./);
  });

  it("is a server-safe component (no 'use client', no hooks)", () => {
    const src = read("src/app/[locale]/track/TrackIdlePanel.tsx");
    expect(src).not.toMatch(/["']use client["']/);
    expect(src).not.toMatch(/\buse(State|Effect|Ref|LayoutEffect|Memo|Callback)\b/);
  });
});

describe("TrackForm uses the panel", () => {
  it("renders <TrackIdlePanel /> with the translated texts in the idle branch", () => {
    const src = read("src/app/[locale]/track/TrackForm.tsx");
    expect(src).toContain('import TrackIdlePanel from "./TrackIdlePanel";');
    expect(src).toContain("<TrackIdlePanel title={t.idleTitle} body={t.idleBody}");
    expect(src).toContain("t.stageReported, t.stageInProgress, t.stageResolved");
  });
});

describe("track idle animations in motion-live.css", () => {
  const live = read("src/app/motion-live.css");
  const used = new Set(classTokens(html).filter((t) => t.includes("mek-live-")).map((t) => t.replace("motion-safe:", "")));

  it("defines a @utility and a matching @keyframes for every mek-live-track-* class the panel uses", () => {
    expect(used.size).toBeGreaterThanOrEqual(7);
    for (const cls of used) {
      expect(live).toContain(`@utility ${cls} {`);
      const keyframes = cls.replace("mek-live-", "");
      expect(live).toContain(`@keyframes ${keyframes} {`);
      const block = live.match(new RegExp(`@utility ${cls} \\{([^}]*)\\}`))?.[1] ?? "";
      expect(block, cls).toContain(`animation: ${keyframes} `);
      expect(block, cls).toContain("var(--d");
      expect(block, cls).toContain("infinite");
    }
  });

  it("animates only transform, opacity and stroke properties (no layout shift)", () => {
    const blocks = [...live.matchAll(/@keyframes (track-[a-z0-9-]+) \{([\s\S]*?)\n\}\n/g)];
    expect(blocks.length).toBe(7);
    const allowed = new Set(["opacity", "transform"]);
    for (const [, name, body] of blocks) {
      const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
      expect(props.length, name).toBeGreaterThan(0);
      for (const prop of props) expect(allowed.has(prop), `${name} animates ${prop}`).toBe(true);
    }
  });

  it("uses a calm loop of about 7 s (rings 2.4 s waves, nothing faster)", () => {
    for (const [, name, secs] of live.matchAll(/animation: (track-[a-z0-9-]+) ([\d.]+)s /g)) {
      expect(Number(secs), name).toBeGreaterThanOrEqual(2.4);
    }
  });
});
