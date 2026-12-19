import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.join(process.cwd(), "src/app/[locale]/page.tsx"), "utf8");
const start = source.indexOf("Partner strip */}");
const strip = source.slice(start);

describe("home page partner strip (Mobile App card)", () => {
  it("is still the last section and keeps its aria-label", () => {
    expect(start).toBeGreaterThan(-1);
    expect(strip).toContain("aria-label={partner.name}");
  });

  it("has exactly one link, to the /app page", () => {
    expect(strip.match(/<Link\b/g)).toHaveLength(1);
    expect(strip).toContain("href={`${base}/app`}");
  });

  it("looks like a card, not loose text", () => {
    expect(strip).not.toContain("link-underline");
    expect(strip).toContain("card-surface");
    // redesign: card-surface carries the 14px corner and the hairline border; the hover only strengthens the border
    expect(strip).toContain("min-h-11");
    expect(strip).toContain("hover:border-[var(--card-border-hover)]");
    expect(strip).toContain("focus-visible:");
  });

  it("reuses existing texts only: title, Coming soon badge, partner label", () => {
    expect(strip).toContain("m.footer.mobileApp");
    expect(strip).toContain("m.app.eyebrow");
    expect(strip).toContain("partner.label");
  });

  it("uses a mirrored arrow and only motion-safe movement", () => {
    expect(strip).toMatch(/name="arrow-right"[\s\S]*?mirror/);
    expect(strip).toContain("motion-safe:group-hover:translate-x-1");
    expect(strip).not.toMatch(/(?<!motion-safe:)(?<!rtl:)group-hover:(-?translate)/);
  });

  it("still renders PartnerLogo with partner.alt", () => {
    expect(strip).toMatch(/<PartnerLogo[^>]*alt=\{partner\.alt\}/);
  });

  it("uses logical classes only (no left-/right- layout)", () => {
    expect(strip).not.toMatch(/(^|[\s"'`:])-?(left|right|ml|mr|pl|pr|text-left|text-right)-/);
  });
});
