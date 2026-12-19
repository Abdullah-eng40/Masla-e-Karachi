import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p));

function pngSize(buf: Buffer) {
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("favicon and app icons (masla 5, redesign phase 1e)", () => {
  it("favicon.ico is a real .ico with 16, 32 and 48 px images and is no longer the Next.js default (25,931 bytes)", () => {
    const ico = read("src/app/favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // icon type
    const count = ico.readUInt16LE(4);
    const sizes: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const e = 6 + i * 16;
      const size = ico[e] === 0 ? 256 : ico[e];
      sizes.push(size);
      const offset = ico.readUInt32LE(e + 12);
      const length = ico.readUInt32LE(e + 8);
      expect(offset + length).toBeLessThanOrEqual(ico.length);
      expect(pngSize(ico.subarray(offset, offset + length))).toEqual({ width: size, height: size });
    }
    expect(sizes.sort((a, b) => a - b)).toEqual([16, 32, 48]);
    expect(ico.length).not.toBe(25931);
    expect(ico.length).toBeLessThan(20_000);
  });

  it("icon.png is 48x48, and the tab icons are RGBA PNGs (the Next.js build cannot read RGB ones)", () => {
    expect(pngSize(read("src/app/icon.png"))).toEqual({ width: 48, height: 48 });
    expect(read("src/app/icon.png")[25]).toBe(6); // PNG colour type 6 = RGBA
    const ico = read("src/app/favicon.ico");
    for (let i = 0; i < ico.readUInt16LE(4); i += 1) {
      const offset = ico.readUInt32LE(6 + i * 16 + 12);
      expect(ico[offset + 25]).toBe(6);
    }
  });

  it("layout metadata lists icon, shortcut and apple icons that exist", () => {
    const layout = read("src/app/[locale]/layout.tsx").toString("utf8");
    expect(layout).toContain('url: "/favicon.ico"');
    expect(layout).toContain('url: "/icon.svg"');
    expect(layout).toContain('url: "/icon.png"');
    expect(layout).toContain('shortcut: "/favicon.ico"');
    expect(layout).toContain('apple: "/icons/apple-touch-icon.png"');
    expect(existsSync(path.join(root, "public/icons/apple-touch-icon.png"))).toBe(true);
    // the language proxy skips paths with a file extension, so /favicon.ico is never redirected to /en/favicon.ico
    expect(read("src/proxy.ts").toString("utf8")).toContain(".*\\\\..*");
  });

  it("the generator script is in place and tells how to run it", () => {
    const script = read("scripts/generate-favicons.mjs").toString("utf8");
    for (const part of ["node scripts/generate-favicons.mjs", "npm i -D sharp", "favicon.ico", "icon.png", "public/logo.png", "icon.svg"]) {
      expect(script).toContain(part);
    }
  });

  it("the script writes the new lime and dark background directly (the old 'green is 60 more than red' test cannot see lime)", () => {
    const script = read("scripts/generate-favicons.mjs").toString("utf8");
    expect(script).toContain('const LIME = "#C3FF01"');
    expect(script).toContain('const BACKGROUND = "#0C1010"');
    expect(script).not.toMatch(/#1A1A1A|g > r \+ 60/i);
  });

  it("icon.svg is the lime K on the dark tile", () => {
    const svg = read("src/app/icon.svg").toString("utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain('fill="#C3FF01"');
    expect(svg).toContain('fill="#0C1010"');
  });

  it("home-screen and app icons have the exact sizes, and the iOS icon has no transparency", () => {
    const sizes: Record<string, number> = {
      "public/icons/apple-touch-icon.png": 180,
      "public/icons/icon-192.png": 192,
      "public/icons/icon-512.png": 512,
      "public/icons/icon-maskable-512.png": 512,
    };
    for (const [file, size] of Object.entries(sizes)) expect(pngSize(read(file)), file).toEqual({ width: size, height: size });
    // PNG colour type 2 = RGB without alpha (sharp flattens the full-bleed icons)
    expect(read("public/icons/apple-touch-icon.png")[25]).toBe(2);
    expect(read("public/icons/icon-maskable-512.png")[25]).toBe(2);
  });

  it("logo files: logo.png keeps its 500x500 canvas (share images read it), logo-tight.png is the cropped lime artwork", () => {
    expect(pngSize(read("public/logo.png"))).toEqual({ width: 500, height: 500 });
    const tight = pngSize(read("public/logo-tight.png"));
    expect(tight).toEqual({ width: 416, height: 203 });
    const logoComponent = read("src/components/layout/Logo.tsx").toString("utf8");
    expect(logoComponent).toContain('src="/logo-tight.png"');
    expect(logoComponent).toContain("width={416}");
    expect(logoComponent).toContain("height={203}");
    expect(logoComponent).toContain('alt="Masla-e-Karachi"');
  });
});
