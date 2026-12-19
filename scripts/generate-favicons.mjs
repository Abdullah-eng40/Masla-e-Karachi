#!/usr/bin/env node
/**
 * Makes the favicon and every app icon from ONE source picture: scripts/brand/logo-source.png
 * (the lime "MK" outline mark on black, 2048 x 2048).
 *
 * Writes:
 *   src/app/favicon.ico                   16, 32 and 48 px (PNG entries, works everywhere)
 *   src/app/icon.png                      48x48
 *   public/icons/apple-touch-icon.png     180x180, no transparency
 *   public/icons/icon-192.png, icon-512.png            Android / PWA "any" icons
 *   public/icons/icon-maskable-512.png    mark inside the safe circle (Android may cut the corners)
 *
 * It does NOT touch public/logo.png, public/logo-tight.png or public/logo-small.webp: those stay the Masla-e-Karachi wordmark
 * used by the header, footer, offline page and share images. The "MK" mark is only for the tab icon and the app icons above.
 *
 * src/app/icon.svg (the vector tab icon) is a traced copy of the same mark and is not rewritten here.
 *
 * Run:   node scripts/generate-favicons.mjs
 * Needs: sharp (already a dependency of this project; if it is missing run:  npm i -D sharp)
 *
 * How the source becomes a transparent logo: the picture is lime on black, so the green channel tells how much
 * "mark" each pixel holds. That becomes the alpha channel, and every pixel is painted in the brand lime (#C3FF01).
 * Brand colours are written here directly (lime #C3FF01, background #0C1010 = --color-bg of the dark theme).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

let sharp;
try {
  ({ default: sharp } = await import("sharp"));
} catch {
  console.error("sharp is not installed. Run:  npm i -D sharp   and then:  node scripts/generate-favicons.mjs");
  process.exit(1);
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(root, "scripts", "brand", "logo-source.png");
const OUT = {
  ico: path.join(root, "src", "app", "favicon.ico"),
  png: path.join(root, "src", "app", "icon.png"),
  apple: path.join(root, "public", "icons", "apple-touch-icon.png"),
  icon192: path.join(root, "public", "icons", "icon-192.png"),
  icon512: path.join(root, "public", "icons", "icon-512.png"),
  maskable: path.join(root, "public", "icons", "icon-maskable-512.png"),
};

const LIME = "#C3FF01";
const LIME_RGB = [0xc3, 0xff, 0x01];
const BACKGROUND = "#0C1010"; // --color-bg of the dark theme in globals.css
const ICO_SIZES = [16, 32, 48];

// 1. Source -> transparent lime mark, cropped to the artwork.
const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const rgba = Buffer.alloc(info.width * info.height * 4);
let minX = info.width, minY = info.height, maxX = 0, maxY = 0;
for (let i = 0, p = 0; i < data.length; i += 3, p += 4) {
  // smoothstep of the green channel between "black" (24) and "full lime" (190)
  const t = Math.min(1, Math.max(0, (data[i + 1] - 24) / (190 - 24)));
  const a = Math.round(t * t * (3 - 2 * t) * 255);
  rgba[p] = LIME_RGB[0];
  rgba[p + 1] = LIME_RGB[1];
  rgba[p + 2] = LIME_RGB[2];
  rgba[p + 3] = a;
  if (a > 12) {
    const x = (p / 4) % info.width;
    const y = Math.floor(p / 4 / info.width);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
}
const mark = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
  .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
  .png()
  .toBuffer();
const markMeta = await sharp(mark).metadata();
const ratio = markMeta.width / markMeta.height;

/** The mark scaled to a given width, as a PNG buffer. */
const markAtWidth = (w) => sharp(mark).resize({ width: Math.round(w), kernel: "lanczos3" }).png().toBuffer();

/** A square icon: solid background, mark centred at `fill` (share of the canvas width). */
async function squareIcon(size, fill, radius = 0, opaque = false) {
  const w = Math.round(size * fill);
  const layer = await markAtWidth(w);
  const h = (await sharp(layer).metadata()).height;
  let img = sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } }).composite([
    { input: layer, left: Math.round((size - w) / 2), top: Math.round((size - h) / 2) },
  ]);
  if (radius > 0) {
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: mask, blend: "dest-in" }]);
  }
  // iOS and maskable icons must have no transparency at all (PNG colour type 2).
  return opaque ? img.removeAlpha().png().toBuffer() : img.png().toBuffer();
}

// 3. App and tab icons.
await mkdir(path.dirname(OUT.apple), { recursive: true });
await writeFile(OUT.apple, await squareIcon(180, 0.66, 0, true));
await writeFile(OUT.icon192, await squareIcon(192, 0.66));
await writeFile(OUT.icon512, await squareIcon(512, 0.66));
// Maskable: the mark's diagonal must stay inside the safe circle (40 % of the canvas as radius).
await writeFile(OUT.maskable, await squareIcon(512, 0.56, 0, true));
await writeFile(OUT.png, await squareIcon(48, 0.84, 9));

// favicon.ico: PNG entries, 16 / 32 / 48 px.
const entries = await Promise.all(ICO_SIZES.map((s) => squareIcon(s, 0.86, Math.round(s * 0.2))));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
const dir = Buffer.alloc(16 * entries.length);
let offset = 6 + dir.length;
entries.forEach((png, i) => {
  const s = ICO_SIZES[i];
  dir.writeUInt8(s, i * 16);
  dir.writeUInt8(s, i * 16 + 1);
  dir.writeUInt16LE(1, i * 16 + 4);
  dir.writeUInt16LE(32, i * 16 + 6);
  dir.writeUInt32LE(png.length, i * 16 + 8);
  dir.writeUInt32LE(offset, i * 16 + 12);
  offset += png.length;
});
await writeFile(OUT.ico, Buffer.concat([header, dir, ...entries]));

console.log(`mark ${markMeta.width}x${markMeta.height} (ratio ${ratio.toFixed(3)}); icons written, lime ${LIME}`);
