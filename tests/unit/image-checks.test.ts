import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { GPS_MATCH_RADIUS_M, hashDistance, processMedia } from "@/lib/image";

/* Fixtures are built at test time (no binary files in the repo). */

const asFile = (data: Buffer | Uint8Array, name: string, type: string) => new File([new Uint8Array(data)], name, { type });

// Karachi, near Clifton: 24 deg 51' 30" N, 67 deg 0' 30" E  =  24.858333, 67.008333
const PHOTO_LAT = 24 + 51 / 60 + 30 / 3600;
const PHOTO_LNG = 67 + 0 / 60 + 30 / 3600;

/** A picture with real detail (a diagonal gradient and a bright block), so its hash is not "flat". */
async function patternPhoto(opts: { gps?: boolean; invert?: boolean; width?: number; extra?: Record<string, unknown> } = {}) {
  const width = opts.width ?? 160;
  const height = Math.round(width * 0.75);
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bright = x > width * 0.55 && y < height * 0.45;
      let v = Math.round(((x + y) / (width + height)) * 255);
      if (bright) v = 255;
      if (opts.invert) v = 255 - v;
      const i = (y * width + x) * 3;
      raw[i] = raw[i + 1] = raw[i + 2] = v;
    }
  }
  const image = sharp(raw, { raw: { width, height, channels: 3 } }).jpeg();
  return opts.gps
    ? image
        .withExif({
          IFD3: {
            GPSLatitudeRef: "N",
            GPSLatitude: "24/1 51/1 30/1",
            GPSLongitudeRef: "E",
            GPSLongitude: "67/1 0/1 30/1",
          },
        })
        .toBuffer()
    : image.toBuffer();
}

const PIN_HERE = { latitude: PHOTO_LAT, longitude: PHOTO_LNG };
const PIN_FAR = { latitude: 24.95, longitude: 67.15 }; // roughly 18 km away

describe("photo checks - GPS match", () => {
  it("the fixture really has GPS (so the tests below prove something)", async () => {
    const input = await patternPhoto({ gps: true });
    expect((await sharp(input).metadata()).exif).toBeDefined();
  });

  it("says 'close' when the photo GPS is near the pin", async () => {
    const out = await processMedia(asFile(await patternPhoto({ gps: true }), "a.jpg", "image/jpeg"), { pin: PIN_HERE });
    expect(out.checks?.gpsMatch).toBe(true);
  });

  it("still says 'close' for a pin placed a few hundred metres away by hand", async () => {
    const pin = { latitude: PHOTO_LAT + 0.002, longitude: PHOTO_LNG }; // about 220 m
    const out = await processMedia(asFile(await patternPhoto({ gps: true }), "a.jpg", "image/jpeg"), { pin });
    expect(out.checks?.gpsMatch).toBe(true);
    expect(GPS_MATCH_RADIUS_M).toBeGreaterThan(220);
  });

  it("says 'far' when the photo GPS is far from the pin", async () => {
    const out = await processMedia(asFile(await patternPhoto({ gps: true }), "a.jpg", "image/jpeg"), { pin: PIN_FAR });
    expect(out.checks?.gpsMatch).toBe(false);
  });

  it("says 'unknown' (null) when the photo has no GPS", async () => {
    const out = await processMedia(asFile(await patternPhoto(), "a.jpg", "image/jpeg"), { pin: PIN_HERE });
    expect(out.checks?.gpsMatch).toBeNull();
  });

  it("says 'unknown' (null) when no pin is given, and when the pin is not a number", async () => {
    const input = await patternPhoto({ gps: true });
    expect((await processMedia(asFile(input, "a.jpg", "image/jpeg"))).checks?.gpsMatch).toBeNull();
    const bad = await processMedia(asFile(input, "a.jpg", "image/jpeg"), { pin: { latitude: Number.NaN, longitude: 67 } });
    expect(bad.checks?.gpsMatch).toBeNull();
  });
});

describe("photo checks - privacy", () => {
  it("the result holds only the three hints: no GPS numbers anywhere", async () => {
    const out = await processMedia(asFile(await patternPhoto({ gps: true }), "a.jpg", "image/jpeg"), { pin: PIN_HERE });
    expect(Object.keys(out.checks ?? {}).sort()).toEqual(["aiFlag", "gpsMatch", "hash"]);
    const text = JSON.stringify(out.checks);
    expect(text).not.toContain("24.85");
    expect(text).not.toContain("67.00");
  });

  it("the EXIF (GPS, phone model, time) is still removed from the stored photo", async () => {
    const input = await patternPhoto({ gps: true });
    const out = await processMedia(asFile(input, "a.jpg", "image/jpeg"), { pin: PIN_HERE });
    expect((await sharp(out.buffer).metadata()).exif).toBeUndefined();
    expect(out.buffer.includes(Buffer.from("Exif"))).toBe(false);
  });
});

describe("photo checks - fingerprint (hash)", () => {
  it("is 16 lowercase hex characters", async () => {
    const out = await processMedia(asFile(await patternPhoto(), "a.jpg", "image/jpeg"));
    expect(out.checks?.hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("the same image always gives the same hash", async () => {
    const input = await patternPhoto();
    const a = await processMedia(asFile(input, "a.jpg", "image/jpeg"));
    const b = await processMedia(asFile(input, "b.jpg", "image/jpeg"));
    expect(a.checks?.hash).toBe(b.checks?.hash);
  });

  it("a resized copy of the same picture stays (almost) the same", async () => {
    const small = await processMedia(asFile(await patternPhoto({ width: 160 }), "a.jpg", "image/jpeg"));
    const large = await processMedia(asFile(await patternPhoto({ width: 640 }), "b.jpg", "image/jpeg"));
    const distance = hashDistance(small.checks?.hash ?? "", large.checks?.hash ?? "");
    expect(distance).not.toBeNull();
    expect(distance as number).toBeLessThanOrEqual(4);
  });

  it("a different picture gives a different hash", async () => {
    const a = await processMedia(asFile(await patternPhoto(), "a.jpg", "image/jpeg"));
    const b = await processMedia(asFile(await patternPhoto({ invert: true }), "b.jpg", "image/jpeg"));
    expect(a.checks?.hash).not.toBe(b.checks?.hash);
    expect(hashDistance(a.checks?.hash ?? "", b.checks?.hash ?? "") as number).toBeGreaterThan(10);
  });

  it("hashDistance counts differing bits and refuses invalid hashes", () => {
    expect(hashDistance("0000000000000000", "0000000000000000")).toBe(0);
    expect(hashDistance("0000000000000000", "ffffffffffffffff")).toBe(64);
    expect(hashDistance("0000000000000001", "0000000000000003")).toBe(1);
    expect(hashDistance("nothex", "0000000000000000")).toBeNull();
  });
});

describe("photo checks - AI marker", () => {
  it("is false for an ordinary photo", async () => {
    const out = await processMedia(asFile(await patternPhoto(), "a.jpg", "image/jpeg"));
    expect(out.checks?.aiFlag).toBe(false);
  });

  it("is true when the file carries the IPTC 'trained algorithmic media' mark", async () => {
    const xmp =
      '<x:xmpmeta><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>';
    const input = await sharp(await patternPhoto())
      .png()
      .withMetadata({ exif: { IFD0: { ImageDescription: xmp } } })
      .toBuffer();
    expect(input.includes(Buffer.from("trainedAlgorithmicMedia"))).toBe(true);
    const out = await processMedia(asFile(input, "ai.png", "image/png"));
    expect(out.checks?.aiFlag).toBe(true);
  });

  it("is true for a generator name in the file, and never rejects the photo", async () => {
    const input = await sharp(await patternPhoto())
      .withExif({ IFD0: { Software: "Midjourney v6" } })
      .jpeg()
      .toBuffer();
    const out = await processMedia(asFile(input, "ai.jpg", "image/jpeg"));
    expect(out.checks?.aiFlag).toBe(true);
    expect(out.contentType).toBe("image/jpeg"); // flagged, but still accepted
  });
});
