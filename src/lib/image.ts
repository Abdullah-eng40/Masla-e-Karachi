import sharp, { type Metadata } from "sharp";

/**
 * An error whose message is safe to show to the visitor (size, type, unreadable picture ...).
 * The upload routes pass ONLY the message of a MediaError to the browser; any other error (a library or
 * system problem) is logged on the server and answered with a generic text, so no internal detail leaks.
 */
export class MediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaError";
  }
}

export interface ProcessedMedia {
  buffer: Buffer;
  contentType: string;
  extension: string;
  isVideo: boolean;
  /** Hints about a PHOTO (never for a video). Only these three values leave this file; the GPS position itself never does. */
  checks?: PhotoChecks;
}

/**
 * Three hints about an uploaded photo, for the moderators. They are only HINTS: nothing is ever rejected
 * because of them (many phones have GPS switched off, and no AI detector is always right).
 *  - hash:     8x8 "average hash" fingerprint as 16 hex characters. The same photo uploaded again gives the same hash.
 *  - gpsMatch: true = the photo's GPS position is close to the complaint pin, false = far away,
 *              null = no GPS in the photo, or no pin was given. The real GPS position is never stored or returned.
 *  - aiFlag:   true = the file says it was made by AI (C2PA / IPTC "digital source type" / generator names).
 *              false does NOT mean the photo is real: most AI files carry no such mark.
 */
export interface PhotoChecks {
  hash: string | null;
  gpsMatch: boolean | null;
  aiFlag: boolean;
}

/** A photo taken within this many metres of the complaint pin counts as "close" (a pin is often placed by hand). */
export const GPS_MATCH_RADIUS_M = 500;

/**
 * Hard size limit for one uploaded photo. The same 4 MB is used by the form
 * (compress-image.ts) and sits just under Vercel's own request limit (about 4.5 MB).
 */
export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600; // px, long edge - keeps files small on slow internet

/**
 * Largest picture (width x height) we will decode. The 4 MB file limit does NOT protect against a
 * "decompression bomb": a 4 MB PNG can describe a 16000 x 16000 picture (256 million pixels, about 1 GB
 * once decoded). 40 million pixels is more than any real photo that fits into 4 MB (a 12 MP phone photo
 * is 12 million) and keeps the worst case small. sharp's own default is 268 million.
 */
export const MAX_INPUT_PIXELS = 40_000_000;

/**
 * Options for EVERY sharp() call that reads the upload (checks, metadata and the final re-encode), so
 * the limits can never be forgotten in one place:
 *  - limitInputPixels: the bomb limit above.
 *  - failOn "warning": a damaged / truncated file is refused instead of being half-decoded.
 *  - animated false + pages 1: an animated GIF/WebP or a multi-page file is read as its FIRST frame only
 *    (no work proportional to the number of frames).
 */
const SHARP_INPUT = { limitInputPixels: MAX_INPUT_PIXELS, failOn: "warning", animated: false, pages: 1 } as const;

/**
 * Picture formats we accept, judged from the BYTES (sharp's own sniffing), never from the file name or the
 * browser's `Content-Type`. SVG is deliberately not here: it is XML that can pull in other files and is
 * not a photo. TIFF / PDF / raw formats are not here either: nobody sends a complaint photo in them.
 */
const ALLOWED_INPUT_FORMATS = new Set(["jpeg", "png", "webp", "gif", "heif"]);

const TOO_MANY_PIXELS = "This picture is too large (too many pixels). Please upload a smaller photo.";
const UNREADABLE_IMAGE = "This image could not be read. Try a JPG or PNG photo.";

// A real MP4 / MOV file has one of these box types right after its 4-byte size field.
const VIDEO_FIRST_BOXES = ["ftyp", "moov", "mdat", "wide", "free", "skip"];

function looksLikeVideo(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return VIDEO_FIRST_BOXES.includes(buffer.toString("latin1", 4, 8));
}

/* ------------------------------------------------------------------ *
 * MP4 / MOV location scrubbing
 *
 * The file is a tree of "boxes": [4 byte size][4 byte type][payload].
 * We walk the tree by the size fields (so the huge `mdat` box with the
 * real video data is skipped, never searched) and blank ONLY the boxes
 * that hold a GPS position:
 *   moov/udta/(c)xyz            Apple / Android location tag
 *   moov/udta/loci              3GPP location
 *   moov/trak/udta/(c)xyz|loci  same, per track
 *   moov/meta -> keys + ilst    QuickTime "...location.ISO6709" items
 *   moov/udta/meta/ilst/(c)xyz  iTunes-style location item
 * A blanked box keeps its size, is renamed "free" and its payload zeroed,
 * so every offset in the file stays valid and the video still plays.
 * Other metadata (device model, time) is left alone - removing all of it
 * needs a full re-encode with ffmpeg. Video uploads are switched off for
 * that reason (see processMedia), so this scrubber is only used when a
 * caller explicitly passes { allowVideo: true }.
 * ------------------------------------------------------------------ */

interface Box {
  start: number;
  end: number;
  headerSize: number;
  type: string;
}

const COPYRIGHT_XYZ = "\u00a9xyz"; // latin1 bytes A9 78 79 7A
const LOCI = "loci";
const GPS_UDTA_TYPES = new Set([COPYRIGHT_XYZ, LOCI]);
const MAX_DEPTH_BOXES = 10_000; // sanity limit on boxes per level

class VideoStructureError extends Error {}

/** Reads the sibling boxes between `from` and `to`. Throws if the sizes do not add up. */
function readBoxes(buf: Buffer, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  let pos = from;

  while (to - pos >= 8) {
    if (boxes.length >= MAX_DEPTH_BOXES) throw new VideoStructureError("too many boxes");

    let size = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    let headerSize = 8;

    if (size === 1) {
      // 64-bit "largesize" follows the type
      if (to - pos < 16) throw new VideoStructureError("bad largesize");
      const big = buf.readBigUInt64BE(pos + 8);
      if (big > BigInt(to - pos)) throw new VideoStructureError("box too large");
      size = Number(big);
      headerSize = 16;
    } else if (size === 0) {
      size = to - pos; // "extends to the end of the parent"
    }

    if (size < headerSize || pos + size > to) throw new VideoStructureError("bad box size");
    boxes.push({ start: pos, end: pos + size, headerSize, type });
    pos += size;
  }

  // Up to 7 stray bytes of padding at the end are tolerated, but only if they are zeros.
  for (let i = pos; i < to; i++) {
    if (buf[i] !== 0) throw new VideoStructureError("garbage after last box");
  }
  return boxes;
}

/** Turns one box into an empty "free" box of the same size. */
function blankBox(buf: Buffer, box: Box): void {
  buf.write("free", box.start + 4, "latin1");
  buf.fill(0, box.start + box.headerSize, box.end);
}

function scrubUdta(buf: Buffer, udta: Box): void {
  for (const child of readBoxes(buf, udta.start + udta.headerSize, udta.end)) {
    if (GPS_UDTA_TYPES.has(child.type)) blankBox(buf, child);
    else if (child.type === "meta") scrubMeta(buf, child); // iTunes-style: udta/meta/ilst/(c)xyz
  }
}

/** Indexes (1-based) of `keys` entries that describe a location. */
function findLocationKeyIndexes(buf: Buffer, keysBox: Box): Set<number> {
  const found = new Set<number>();
  let pos = keysBox.start + keysBox.headerSize + 4; // skip version + flags
  if (pos + 4 > keysBox.end) return found;
  const entryCount = buf.readUInt32BE(pos);
  pos += 4;

  for (let index = 1; index <= entryCount && pos + 8 <= keysBox.end; index++) {
    const size = buf.readUInt32BE(pos);
    if (size < 8 || pos + size > keysBox.end) break;
    const name = buf.toString("latin1", pos + 8, pos + size).toLowerCase();
    if (name.includes("location") || name.includes("gps") || name.includes("iso6709")) found.add(index);
    pos += size;
  }
  return found;
}

function scrubMeta(buf: Buffer, meta: Box): void {
  let contentStart = meta.start + meta.headerSize;
  // ISO "meta" is a full box (4 bytes version/flags = 0); the old QuickTime one is not.
  if (contentStart + 4 <= meta.end && buf.readUInt32BE(contentStart) === 0) contentStart += 4;

  const children = readBoxes(buf, contentStart, meta.end);
  const ilstBox = children.find((c) => c.type === "ilst");
  if (!ilstBox) return;

  const keysBox = children.find((c) => c.type === "keys");
  const locationIndexes = keysBox ? findLocationKeyIndexes(buf, keysBox) : new Set<number>();

  for (const item of readBoxes(buf, ilstBox.start + ilstBox.headerSize, ilstBox.end)) {
    // iTunes style: the item is named "(c)xyz". QuickTime style: named by its key index (a 32-bit number).
    if (item.type === COPYRIGHT_XYZ || locationIndexes.has(buf.readUInt32BE(item.start + 4))) {
      blankBox(buf, item);
    }
  }
}

function scrubMoov(buf: Buffer, moov: Box): void {
  for (const child of readBoxes(buf, moov.start + moov.headerSize, moov.end)) {
    if (child.type === "udta") scrubUdta(buf, child);
    else if (child.type === "meta") scrubMeta(buf, child);
    else if (child.type === "trak") {
      for (const inner of readBoxes(buf, child.start + child.headerSize, child.end)) {
        if (inner.type === "udta") scrubUdta(buf, inner);
        else if (inner.type === "meta") scrubMeta(buf, inner);
      }
    }
  }
}

/**
 * Blanks GPS location boxes inside an MP4/MOV and returns a scrubbed COPY.
 * Only the box tree is walked; the media data (`mdat`) is never read or
 * changed, so bytes like "loci" that happen to appear inside real video data
 * are left alone.
 * Throws an Error with a short, user-safe message if the file is not a
 * well-formed MP4/MOV (we refuse it rather than store an unchecked file).
 */
export function scrubVideoLocation(buffer: Buffer): Buffer {
  const out = Buffer.from(buffer);
  try {
    const top = readBoxes(out, 0, out.length);
    const moov = top.find((b) => b.type === "moov");
    if (!moov) throw new VideoStructureError("no moov box");
    scrubMoov(out, moov);
  } catch (err) {
    if (err instanceof VideoStructureError || err instanceof RangeError) {
      throw new MediaError("This file is not a valid MP4/MOV video.");
    }
    throw err;
  }
  return out;
}

export interface ProcessMediaOptions {
  /** Accept MP4/MOV (GPS boxes blanked, other metadata kept). Off by default: photos only. */
  allowVideo?: boolean;
  /** The complaint pin. When given, the photo's GPS (if any) is compared with it and only a yes/no is returned. */
  pin?: { latitude: number; longitude: number } | null;
}

/* ------------------------------------------------------------------ *
 * Photo checks (hints for moderators, see PhotoChecks)
 * All of this runs on the ORIGINAL upload, before the EXIF is removed.
 * ------------------------------------------------------------------ */

/** Reads the GPS position out of a raw EXIF block. Returns null if there is none or the block is malformed. Never throws. */
function readExifGps(exif: Buffer): { lat: number; lng: number } | null {
  try {
    // sharp gives the block starting with "Exif\0\0"; the TIFF data follows.
    const base = exif.length >= 6 && exif.toString("latin1", 0, 4) === "Exif" ? 6 : 0;
    if (exif.length < base + 8) return null;
    const order = exif.toString("latin1", base, base + 2);
    const le = order === "II";
    if (!le && order !== "MM") return null;
    const u16 = (o: number) => (le ? exif.readUInt16LE(o) : exif.readUInt16BE(o));
    const u32 = (o: number) => (le ? exif.readUInt32LE(o) : exif.readUInt32BE(o));
    if (u16(base + 2) !== 42) return null;

    const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
    // Position (relative to the TIFF start) of the value of one IFD entry, or null if it does not fit.
    const entries = (ifdOffset: number) => {
      const start = base + ifdOffset;
      if (start + 2 > exif.length) return [];
      const count = Math.min(u16(start), 200);
      const list: { tag: number; type: number; count: number; valueAt: number }[] = [];
      for (let i = 0; i < count; i++) {
        const e = start + 2 + i * 12;
        if (e + 12 > exif.length) break;
        const type = u16(e + 2);
        const n = u32(e + 4);
        const size = (TYPE_SIZE[type] ?? 0) * n;
        const valueAt = size <= 4 ? e + 8 : base + u32(e + 8);
        if (size === 0 || valueAt + size > exif.length) continue;
        list.push({ tag: u16(e), type, count: n, valueAt });
      }
      return list;
    };

    const gpsPointer = entries(u32(base + 4)).find((e) => e.tag === 0x8825);
    if (!gpsPointer) return null;
    const gps = entries(u32(gpsPointer.valueAt));
    const get = (tag: number) => gps.find((e) => e.tag === tag);

    const latRef = get(1);
    const lat = get(2);
    const lngRef = get(3);
    const lng = get(4);
    if (!latRef || !lat || !lngRef || !lng || lat.type !== 5 || lng.type !== 5 || lat.count < 3 || lng.count < 3) return null;

    const dms = (at: number) => {
      let total = 0;
      for (let i = 0; i < 3; i++) {
        const num = u32(at + i * 8);
        const den = u32(at + i * 8 + 4);
        if (den === 0) return null;
        total += num / den / 60 ** i;
      }
      return total;
    };
    const latValue = dms(lat.valueAt);
    const lngValue = dms(lng.valueAt);
    if (latValue === null || lngValue === null) return null;

    const latSign = exif.toString("latin1", latRef.valueAt, latRef.valueAt + 1).toUpperCase() === "S" ? -1 : 1;
    const lngSign = exif.toString("latin1", lngRef.valueAt, lngRef.valueAt + 1).toUpperCase() === "W" ? -1 : 1;
    const result = { lat: latSign * latValue, lng: lngSign * lngValue };
    // (0, 0) is what some phones write when they have no fix: treat it as "no GPS".
    if (Math.abs(result.lat) > 90 || Math.abs(result.lng) > 180 || (result.lat === 0 && result.lng === 0)) return null;
    return result;
  } catch {
    return null;
  }
}

/** Distance in metres between two coordinates (haversine). */
function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** true = close to the pin, false = far, null = the photo has no GPS (or there is no valid pin). Reads, never stores, the GPS. */
function checkGpsMatch(exif: Buffer | undefined, pin: ProcessMediaOptions["pin"]): boolean | null {
  if (!exif || !pin || !Number.isFinite(pin.latitude) || !Number.isFinite(pin.longitude)) return null;
  const gps = readExifGps(exif);
  if (!gps) return null;
  return distanceMeters(gps.lat, gps.lng, pin.latitude, pin.longitude) <= GPS_MATCH_RADIUS_M;
}

/**
 * 8x8 grayscale "average hash": 64 bits, each one "is this cell brighter than the average?", as 16 hex characters.
 * The same picture re-saved or resized gives the same (or a very close) hash. A completely flat picture has no
 * detail, so every flat colour gets the same hash (all zeros): that is a known limit of the method.
 */
async function perceptualHash(input: Buffer): Promise<string | null> {
  try {
    const { data } = await sharp(input, SHARP_INPUT)
      .rotate()
      .grayscale()
      .resize(8, 8, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (data.length < 64) return null;
    let sum = 0;
    for (let i = 0; i < 64; i++) sum += data[i];
    const mean = sum / 64;
    let hex = "";
    for (let nibble = 0; nibble < 16; nibble++) {
      let value = 0;
      for (let bit = 0; bit < 4; bit++) value = (value << 1) | (data[nibble * 4 + bit] > mean ? 1 : 0);
      hex += value.toString(16);
    }
    return hex;
  } catch {
    return null;
  }
}

/** How many of the 64 bits differ between two hashes (0 = same picture). Null if either is not a valid hash. */
export function hashDistance(a: string, b: string): number | null {
  if (!/^[0-9a-f]{16}$/.test(a) || !/^[0-9a-f]{16}$/.test(b)) return null;
  let diff = 0;
  for (let i = 0; i < 16; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      diff += x & 1;
      x >>= 1;
    }
  }
  return diff;
}

// Text that AI tools / the C2PA standard leave in a file. Searched case-insensitively in the raw bytes.
const AI_MARKERS = [
  "trainedalgorithmicmedia", // IPTC digital source type (also inside C2PA manifests)
  "compositewithtrainedalgorithmicmedia",
  "algorithmicmedia",
  "compositesynthetic",
  "ai generated",
  "ai-generated",
  "made with ai",
  "dall-e",
  "midjourney",
  "stable diffusion",
];

/** True if the file itself says it was made by AI. A false does not prove the photo is real. */
function hasAiMarker(input: Buffer): boolean {
  const text = input.toString("latin1").toLowerCase();
  return AI_MARKERS.some((marker) => text.includes(marker));
}

async function runPhotoChecks(input: Buffer, pin: ProcessMediaOptions["pin"]): Promise<PhotoChecks> {
  let exif: Buffer | undefined;
  try {
    exif = (await sharp(input, SHARP_INPUT).metadata()).exif;
  } catch {
    exif = undefined;
  }
  return {
    hash: await perceptualHash(input),
    gpsMatch: checkGpsMatch(exif, pin),
    aiFlag: hasAiMarker(input),
  };
}

/**
 * Looks at the HEADER of the upload before anything decodes it: the real format (from the bytes) must be on the
 * allow-list and the picture must not be bigger than MAX_INPUT_PIXELS. Throws only short, user-safe messages
 * (the upload routes pass them to the visitor).
 */
async function assertSafePicture(input: Buffer): Promise<void> {
  let meta: Metadata;
  try {
    meta = await sharp(input, SHARP_INPUT).metadata();
  } catch (err) {
    if (err instanceof Error && /pixel limit/i.test(err.message)) throw new MediaError(TOO_MANY_PIXELS);
    throw new MediaError(UNREADABLE_IMAGE);
  }
  if (!meta.format || !ALLOWED_INPUT_FORMATS.has(meta.format)) {
    throw new MediaError("Unsupported image type. Please upload a JPG or PNG photo.");
  }
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width <= 0 || height <= 0) throw new MediaError(UNREADABLE_IMAGE);
  if (width * height > MAX_INPUT_PIXELS) throw new MediaError(TOO_MANY_PIXELS);
}

/**
 * True if a JPEG carries a segment that can hold personal data: APP1 (EXIF with GPS / phone model, XMP), APP3
 * (extra metadata), APP13 (IPTC / Photoshop) or a COM comment. The scan stops at the picture data (SOS), so it
 * only reads the few header bytes. sharp does not write any of them when we never call withMetadata();
 * this is the safety net that keeps the privacy promise even if a library update ever changed that default.
 */
export function jpegHasMetadataSegments(jpeg: Buffer): boolean {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return true; // not a JPEG: do not trust it
  let pos = 2;
  while (pos + 4 <= jpeg.length) {
    if (jpeg[pos] !== 0xff) return true; // broken structure
    const marker = jpeg[pos + 1];
    if (marker === 0xff) {
      pos += 1; // fill byte
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return false; // start of picture data / end: nothing more to read
    if (marker === 0xe1 || marker === 0xe3 || marker === 0xed || marker === 0xfe) return true;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      pos += 2; // markers without a length
      continue;
    }
    pos += 2 + jpeg.readUInt16BE(pos + 2);
  }
  return false;
}

/**
 * Strips EXIF (GPS, phone model, timestamp) from photos and compresses them.
 * sharp() only carries metadata over when `.withMetadata()` is explicitly
 * called - simply re-encoding through sharp already drops EXIF, so we
 * deliberately never call it.
 *
 * Videos are refused unless the caller passes { allowVideo: true }: removing
 * ALL video metadata needs a full re-encode with ffmpeg, which cannot run on
 * Vercel serverless, and blanking only the GPS boxes would overpromise.
 */
export async function processMedia(file: File, options: ProcessMediaOptions = {}): Promise<ProcessedMedia> {
  if (file.size === 0) {
    throw new MediaError("File is empty.");
  }
  if (file.size > MAX_MEDIA_BYTES) {
    throw new MediaError("File exceeds the 4MB limit.");
  }

  const inputBuffer = Buffer.from(await file.arrayBuffer());
  // file.size comes from the request; check what was really received too.
  if (inputBuffer.length === 0) {
    throw new MediaError("File is empty.");
  }
  if (inputBuffer.length > MAX_MEDIA_BYTES) {
    throw new MediaError("File exceeds the 4MB limit.");
  }
  const isVideo = file.type.startsWith("video/");

  if (isVideo && !options.allowVideo) {
    throw new MediaError("Videos are not accepted. Please upload a photo (JPG or PNG).");
  }

  if (isVideo) {
    const isMov = file.type.startsWith("video/quicktime");
    if (!isMov && !file.type.startsWith("video/mp4")) {
      throw new MediaError("Unsupported video format. Use MP4 or MOV.");
    }
    if (!looksLikeVideo(inputBuffer)) {
      throw new MediaError("This file is not a valid MP4/MOV video.");
    }
    return {
      buffer: scrubVideoLocation(inputBuffer),
      contentType: isMov ? "video/quicktime" : "video/mp4",
      extension: isMov ? "mov" : "mp4",
      isVideo: true,
    };
  }

  if (!file.type.startsWith("image/")) {
    throw new MediaError("Unsupported file type. Please upload a photo (JPG or PNG).");
  }

  // Header check FIRST (real format from the bytes, pixel limit, no SVG). Nothing below decodes a file that failed it.
  await assertSafePicture(inputBuffer);

  // Hints for the moderators. Read from the ORIGINAL file (the EXIF is gone after the next step).
  // They never reject a photo and never throw.
  const checks = await runPhotoChecks(inputBuffer, options.pin);

  let outputBuffer: Buffer;
  try {
    outputBuffer = await sharp(inputBuffer, SHARP_INPUT)
      .rotate() // apply EXIF orientation before stripping it, so the photo doesn't end up sideways
      .resize({
        width: MAX_IMAGE_DIMENSION,
        height: MAX_IMAGE_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new MediaError(UNREADABLE_IMAGE);
  }

  // The stored file is always a brand-new JPEG made by sharp (never the upload itself, so bytes hidden after the
  // picture - a "polyglot" - are gone). Last guard: it must carry no EXIF / XMP / IPTC / comment segment.
  if (jpegHasMetadataSegments(outputBuffer)) throw new MediaError(UNREADABLE_IMAGE);

  return { buffer: outputBuffer, contentType: "image/jpeg", extension: "jpg", isVideo: false, checks };
}
