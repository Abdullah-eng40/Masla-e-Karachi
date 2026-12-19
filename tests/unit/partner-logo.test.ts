import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import PartnerLogo, { PARTNER_LOGO_HEIGHT, PARTNER_LOGO_WIDTH } from "@/components/layout/PartnerLogo";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const LOGO = path.join(root, "public", "bano-qabil.png");

describe("PartnerLogo markup (no white box)", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    it(`renders a plain image with the real size at ${size}`, () => {
      const html = renderToStaticMarkup(createElement(PartnerLogo, { size, alt: "Partner" }));
      expect(html).toContain("<img");
      expect(html).toContain('alt="Partner"');
      expect(html).toContain(`width="${PARTNER_LOGO_WIDTH}"`);
      expect(html).toContain(`height="${PARTNER_LOGO_HEIGHT}"`);
      expect(html).toContain('dir="ltr"');
      expect(html).toContain("object-contain");
      expect(html).not.toMatch(/bg-\[#F4F6F2\]|bg-white|border|shadow|rounded|overflow-hidden/);
    });
  }

  it("keeps the heights and the className prop", () => {
    expect(renderToStaticMarkup(createElement(PartnerLogo, { size: "sm", alt: "a" }))).toContain("h-9");
    expect(renderToStaticMarkup(createElement(PartnerLogo, { size: "md", alt: "a" }))).toContain("h-12");
    expect(renderToStaticMarkup(createElement(PartnerLogo, { size: "lg", alt: "a", className: "mt-2" }))).toContain("h-24");
    expect(renderToStaticMarkup(createElement(PartnerLogo, { alt: "a", className: "mt-2" }))).toContain("mt-2");
  });

  it("has no old pill or crop leftovers in the source", () => {
    const src = read("src/components/layout/PartnerLogo.tsx");
    expect(src).not.toContain("#F4F6F2");
    expect(src).not.toContain("144.5%");
    expect(read("src/app/[locale]/complaint/[id]/opengraph-image.tsx")).not.toMatch(/background:\s*WHITE,\s*\n\s*borderRadius: 14/);
  });
});

describe("public/bano-qabil.png", () => {
  it("is transparent: has an alpha channel and transparent corners", async () => {
    const { data, info } = await sharp(LOGO).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(info.width - 1, 0)).toBe(0);
    expect(alphaAt(0, info.height - 1)).toBe(0);
    expect(alphaAt(info.width - 1, info.height - 1)).toBe(0);
  });

  it("matches the size constants used by PartnerLogo and is small enough", async () => {
    const meta = await sharp(LOGO).metadata();
    expect(meta.hasAlpha).toBe(true);
    expect(meta.width).toBe(PARTNER_LOGO_WIDTH);
    expect(meta.height).toBe(PARTNER_LOGO_HEIGHT);
    expect(meta.width!).toBeLessThanOrEqual(480);
    expect(readFileSync(LOGO).length).toBeLessThan(100 * 1024);
  });
});
