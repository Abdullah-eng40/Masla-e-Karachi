import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const publicDir = path.join(process.cwd(), "public");
const MAX_BYTES = 500 * 1024;

/** Every file under public/ (relative path with "/"), except public/video/**. */
function publicFiles(dir = publicDir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    const rel = path.relative(publicDir, full).split(path.sep).join("/");
    if (entry.isDirectory()) return rel === "video" ? [] : publicFiles(full);
    return [rel];
  });
}

describe("public/ assets", () => {
  it("everything in public/ is reachable by anyone, so no file (except public/video/**) is larger than 500 KB", () => {
    const files = publicFiles();
    expect(files.length).toBeGreaterThan(0);
    const tooBig = files
      .map((f) => ({ f, bytes: statSync(path.join(publicDir, f)).size }))
      .filter(({ bytes }) => bytes > MAX_BYTES)
      .map(({ f, bytes }) => `${f} (${Math.round(bytes / 1024)} KB)`);
    expect(tooBig, `too big for public/: ${tooBig.join(", ")}`).toEqual([]);
  });

  it("the unused colour palette image is gone (it was 1.7 MB and nothing uses it)", () => {
    expect(existsSync(path.join(publicDir, "masle-karachi-color-palette.jpg"))).toBe(false);
  });
});
