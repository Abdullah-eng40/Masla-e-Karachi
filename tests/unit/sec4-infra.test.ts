import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

/**
 * Task T22 / SEC-4: image pipeline, security headers (CSP), nightly cron, reverse geocoder.
 * Everything is built at test time (no binary fixtures in the repo).
 */

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { GET as cron } from "@/app/api/cron/overdue/route";
import { MAX_INPUT_PIXELS, jpegHasMetadataSegments, processMedia } from "@/lib/image";

const asFile = (data: Buffer | Uint8Array, name: string, type: string) => new File([new Uint8Array(data)], name, { type });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/* ------------------------------------------------------------------ *
 * 1) Image pipeline
 * ------------------------------------------------------------------ */

/** JPEG segment (marker + length + payload). */
function segment(marker: number, payload: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

/** Puts extra segments right after the SOI marker (and the JFIF segment, if any, stays behind them: order does not matter for readers). */
function injectSegments(jpeg: Buffer, extra: Buffer[]): Buffer {
  return Buffer.concat([jpeg.subarray(0, 2), ...extra, jpeg.subarray(2)]);
}

/** A PNG whose HEADER claims `width` x `height` pixels, built by hand (a real one would need gigabytes of memory). */
function pngHeaderOnly(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function jpegWithGps(width = 800, height = 600): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: "#556677" } })
    .jpeg()
    .withExif({
      IFD0: { Make: "SecretPhoneMaker", Model: "SecretModel-9" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "24/1 51/1 30/1", GPSLongitudeRef: "E", GPSLongitude: "67/1 0/1 30/1" },
    })
    .toBuffer();
}

describe("SEC-4 image: output carries no location or other metadata", () => {
  it("the metadata detector sees EXIF / XMP / IPTC / comment in an input, and finds nothing in a clean JPEG", async () => {
    const withExif = await jpegWithGps();
    expect(jpegHasMetadataSegments(withExif)).toBe(true);

    const clean = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    expect(jpegHasMetadataSegments(clean)).toBe(false);
    expect(jpegHasMetadataSegments(injectSegments(clean, [segment(0xfe, Buffer.from("a comment"))]))).toBe(true); // COM
    expect(jpegHasMetadataSegments(injectSegments(clean, [segment(0xed, Buffer.from("Photoshop 3.0\0"))]))).toBe(true); // IPTC
    expect(jpegHasMetadataSegments(Buffer.from("not a jpeg at all"))).toBe(true); // never trusted
  });

  it("EXIF GPS + XMP GPS + IPTC + comment in the upload: none of it is in the stored file", async () => {
    const xmp = Buffer.from(
      'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description exif:GPSLatitude="24,51.5N" exif:GPSLongitude="67,0.5E"/></x:xmpmeta>',
      "latin1"
    );
    const input = injectSegments(await jpegWithGps(), [
      segment(0xe1, xmp),
      segment(0xed, Buffer.from("Photoshop 3.0\0 secret-iptc-caption", "latin1")),
      segment(0xfe, Buffer.from("secret-comment-67.0011")),
    ]);
    expect(input.includes(Buffer.from("exif:GPSLatitude"))).toBe(true); // the fixture really holds it

    const out = await processMedia(asFile(input, "photo.jpg", "image/jpeg"), { pin: { latitude: 24.8583, longitude: 67.0083 } });
    const meta = await sharp(out.buffer).metadata();

    expect(jpegHasMetadataSegments(out.buffer)).toBe(false);
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    for (const secret of ["GPS", "exif", "xmpmeta", "ns.adobe.com", "secret-iptc-caption", "secret-comment", "SecretPhoneMaker", "SecretModel-9", "Photoshop"]) {
      expect(out.buffer.includes(Buffer.from(secret)), secret).toBe(false);
    }
  });

  it("the hints say yes/no only: the real GPS position never leaves processMedia", async () => {
    const out = await processMedia(asFile(await jpegWithGps(), "photo.jpg", "image/jpeg"), { pin: { latitude: 24.8583, longitude: 67.0083 } });
    expect(Object.keys(out.checks ?? {}).sort()).toEqual(["aiFlag", "gpsMatch", "hash"]);
    expect(out.checks?.gpsMatch).toBe(true);
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/24\.85|67\.00/);
  });

  it("a PNG with an EXIF chunk becomes a JPEG without metadata", async () => {
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#123" } })
      .png()
      .withExif({ IFD0: { Make: "PngSecretMaker" } })
      .toBuffer();
    const out = await processMedia(asFile(png, "p.png", "image/png"));
    expect(jpegHasMetadataSegments(out.buffer)).toBe(false);
    expect(out.buffer.includes(Buffer.from("PngSecretMaker"))).toBe(false);
  });
});

describe("SEC-4 image: hostile files", () => {
  it("refuses a decompression bomb by its header, before anything is decoded", async () => {
    const bomb = pngHeaderOnly(20000, 20000); // 400 million pixels in a file of a few dozen bytes
    expect(bomb.length).toBeLessThan(200);
    await expect(processMedia(asFile(bomb, "bomb.png", "image/png"))).rejects.toThrow(/too large/);
  });

  it("refuses a huge-dimension image even when the declared pixel count is just over the limit", async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 1;
    await expect(processMedia(asFile(pngHeaderOnly(side, side), "big.png", "image/png"))).rejects.toThrow(/too large/);
  });

  it("still accepts a normal big phone photo (12 megapixels)", async () => {
    const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#888" } }).jpeg({ quality: 30 }).toBuffer();
    expect(photo.length).toBeLessThan(4 * 1024 * 1024);
    const out = await processMedia(asFile(photo, "big.jpg", "image/jpeg"));
    expect(Math.max(...[(await sharp(out.buffer).metadata()).width ?? 0, (await sharp(out.buffer).metadata()).height ?? 0])).toBe(1600);
  });

  it.each([
    ["image/svg+xml", "logo.svg"],
    ["image/jpeg", "photo.jpg"], // SVG that lies about its type
    ["image/png", "photo.png"],
  ])("rejects SVG (declared as %s)", async (type, name) => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><image href="file:///etc/passwd"/><rect width="10" height="10"/></svg>');
    await expect(processMedia(asFile(svg, name, type))).rejects.toThrow(/Unsupported image type/);
  });

  it("rejects TIFF (not a format anyone needs for a complaint photo)", async () => {
    const tiff = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#000" } }).tiff().toBuffer();
    await expect(processMedia(asFile(tiff, "scan.tif", "image/tiff"))).rejects.toThrow(/Unsupported image type/);
  });

  it("judges the BYTES, not the declared type: a PNG sent as image/jpeg is fine, a program sent as image/jpeg is not", async () => {
    const png = await sharp({ create: { width: 30, height: 30, channels: 3, background: "#f00" } }).png().toBuffer();
    const ok = await processMedia(asFile(png, "x.jpg", "image/jpeg"));
    expect(ok.buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true);

    await expect(processMedia(asFile(Buffer.from("MZ\x90\x00 pretend executable"), "x.jpg", "image/jpeg"))).rejects.toThrow(/could not be read/);
  });

  it("a polyglot (JPEG + hidden script and ZIP bytes) is stored as a brand-new clean JPEG", async () => {
    const jpeg = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#0a0" } }).jpeg().toBuffer();
    const poison = Buffer.concat([Buffer.from("<?php system($_GET['c']); ?><script>alert(1)</script>"), Buffer.from("PK\x03\x04hidden.txt")]);
    const polyglot = Buffer.concat([jpeg, poison]);
    expect(polyglot.includes(Buffer.from("<?php"))).toBe(true);

    const out = await processMedia(asFile(polyglot, "p.jpg", "image/jpeg")).catch((e: Error) => e);
    // Either refused (damaged tail) or cleaned: it must never be stored with the poison in it.
    if (out instanceof Error) expect(out.message).toMatch(/could not be read/);
    else {
      expect(out.buffer.includes(Buffer.from("<?php"))).toBe(false);
      expect(out.buffer.includes(Buffer.from("<script"))).toBe(false);
      expect(out.buffer.includes(Buffer.from("PK\x03\x04"))).toBe(false);
      expect(out.buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true);
    }
  });

  it("an animated GIF is read as one frame (no work per frame) and stored as a plain JPEG", async () => {
    const frameH = 20;
    const frames = 6;
    const raw = Buffer.concat(Array.from({ length: frames }, (_, i) => Buffer.alloc(20 * frameH * 3, i * 40)));
    const gif = await sharp(raw, { raw: { width: 20, height: frameH * frames, channels: 3, pageHeight: frameH } }).gif().toBuffer();
    expect((await sharp(gif, { animated: true }).metadata()).pages).toBe(frames); // the fixture is really animated
    const out = await processMedia(asFile(gif, "a.gif", "image/gif"));
    const meta = await sharp(out.buffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect([meta.width, meta.height]).toEqual([20, frameH]);
  });

  it("EXIF orientation is applied before the EXIF is dropped (kept from before)", async () => {
    const sideways = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#123456" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const out = await processMedia(asFile(sideways, "r.jpg", "image/jpeg"));
    const meta = await sharp(out.buffer).metadata();
    expect([meta.width, meta.height]).toEqual([100, 200]);
  });
});

/* ------------------------------------------------------------------ *
 * 2) next.config.ts: security headers
 * ------------------------------------------------------------------ */

async function loadHeaders(env: { supabaseUrl?: string; production?: boolean }) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.supabaseUrl ?? "");
  vi.stubEnv("NODE_ENV", env.production === false ? "development" : "production");
  const config = (await import("../../next.config")).default;
  const rules = await config.headers!();
  const all = rules.find((r) => r.source === "/:path*")!.headers;
  const header = (key: string) => all.find((h) => h.key === key)?.value ?? "";
  const csp = header("Content-Security-Policy");
  const directive = (name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `) || d === name) ?? "";
  return { config, all, header, csp, directive };
}

describe("SEC-4 next.config.ts security headers", () => {
  it("with the Supabase URL set, only that one origin is allowed (no *.supabase.co wildcard)", async () => {
    const { csp, directive } = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co" });
    expect(csp).not.toContain("*.supabase.co");
    expect(directive("img-src")).toContain("https://abcd1234.supabase.co");
    expect(directive("media-src")).toContain("https://abcd1234.supabase.co");
  });

  it("falls back to the wildcard only while the env variable is missing, and never crashes", async () => {
    const { directive } = await loadHeaders({ supabaseUrl: "" });
    expect(directive("img-src")).toContain("https://*.supabase.co");
    const bad = await loadHeaders({ supabaseUrl: "not a url" });
    expect(bad.directive("img-src")).toContain("https://*.supabase.co");
  });

  it("scripts may not call Supabase or Nominatim from the browser (connect-src is self + Turnstile only)", async () => {
    const { directive } = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co" });
    expect(directive("connect-src")).toBe("connect-src 'self' https://challenges.cloudflare.com");
  });

  it("keeps the hard rules: frame-ancestors none, object-src none, base-uri/form-action self, default-src self", async () => {
    const { directive } = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co" });
    expect(directive("frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive("object-src")).toBe("object-src 'none'");
    expect(directive("base-uri")).toBe("base-uri 'self'");
    expect(directive("form-action")).toBe("form-action 'self'");
    expect(directive("default-src")).toBe("default-src 'self'");
    expect(directive("frame-src")).toBe("frame-src https://challenges.cloudflare.com");
  });

  it("no script-src wildcard, no unsafe-eval in production; the only wildcard host is the OSM tile pool (images)", async () => {
    const { directive, csp } = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co" });
    expect(directive("script-src")).not.toContain("*");
    expect(directive("script-src")).not.toContain("unsafe-eval");
    expect(directive("script-src")).toContain("'unsafe-inline'"); // kept on purpose, see SEC-4 report (CSP decision)
    const wildcardHosts = csp.match(/https:\/\/\*\.[a-z.]+/g) ?? [];
    expect(wildcardHosts).toEqual(["https://*.tile.openstreetmap.org"]);
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("allows unsafe-eval only in development", async () => {
    const dev = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co", production: false });
    expect(dev.directive("script-src")).toContain("'unsafe-eval'");
  });

  it("the other security headers are still there", async () => {
    const { header, config } = await loadHeaders({ supabaseUrl: "https://abcd1234.supabase.co" });
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Strict-Transport-Security")).toContain("max-age=");
    expect(header("Permissions-Policy")).toContain("microphone=()");
    expect(config.poweredByHeader).toBe(false);
    expect(config.images?.remotePatterns?.[0]).toMatchObject({ protocol: "https", hostname: "abcd1234.supabase.co" });
  });
});

/* ------------------------------------------------------------------ *
 * 3) Nightly cron
 * ------------------------------------------------------------------ */

describe("SEC-4 /api/cron/overdue", () => {
  const SECRET = "cron-secret-for-tests-0123456789";
  const AUTH_A = "aaaaaaaa-0000-4000-8000-00000000000a";
  const AUTH_B = "bbbbbbbb-0000-4000-8000-00000000000b";
  const uuid = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;
  let fake: FakeSupabase;

  const call = (headers: Record<string, string> = { authorization: `Bearer ${SECRET}` }) =>
    cron(new NextRequest("http://localhost/api/cron/overdue", { headers }));

  beforeEach(() => {
    fake = new FakeSupabase();
    state.fake = fake;
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("refuses every wrong or missing secret with 401 and never caches the answer", async () => {
    for (const headers of [
      {} as Record<string, string>,
      { authorization: "" },
      { authorization: SECRET }, // no "Bearer "
      { authorization: "Bearer " },
      { authorization: "Bearer wrong" },
      { authorization: `Bearer ${SECRET}x` },
      { authorization: `Bearer ${SECRET.slice(0, -1)}` },
      { authorization: `bearer ${SECRET}` },
    ]) {
      const res = await call(headers);
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ ok: false, error: "Unauthorized.", code: "UNAUTHORIZED" });
    }
    expect(fake.rpcCalls).toHaveLength(0); // nothing ran
  });

  it("refuses everybody when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call({ authorization: "Bearer " })).status).toBe(401);
    expect((await call({ authorization: "Bearer undefined" })).status).toBe(401);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("only GET exists (no POST/PUT/DELETE handler)", async () => {
    const mod = await import("@/app/api/cron/overdue/route");
    expect(Object.keys(mod).filter((k) => ["POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual([]);
    expect(mod.dynamic).toBe("force-dynamic");
  });

  it("a good run answers 200 with counts only, marked no-store", async () => {
    fake.rpcResults.run_overdue_check = [{ complaint_id: uuid(1), authority_id: null, kind: "overdue" }];
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, newlyOverdue: 1, cleared: 0 });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("is idempotent: the second call (database says nothing new) writes and sends nothing", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Masla <alerts@example.test>");
    vi.stubEnv("OVERDUE_ALERT_EMAIL", "ops@example.test");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    fake.rpcResults.run_overdue_check = [{ complaint_id: uuid(1), authority_id: null, kind: "overdue" }];
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fake.tables.status_updates).toHaveLength(1);

    fake.rpcResults.run_overdue_check = []; // what run_overdue_check returns once the flags are set
    const second = await (await call()).json();
    expect(second).toMatchObject({ newlyOverdue: 0, emailsSent: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fake.tables.status_updates).toHaveLength(1);
  });

  it("writes the timeline notes in chunks of 200 and loses none", async () => {
    fake.rpcResults.run_overdue_check = Array.from({ length: 450 }, (_, i) => ({ complaint_id: uuid(i + 1), authority_id: null, kind: "overdue" }));
    const res = await call();
    expect((await res.json()).newlyOverdue).toBe(450);
    expect(fake.tables.status_updates).toHaveLength(450);
    expect(new Set(fake.tables.status_updates.map((r) => r.complaint_id)).size).toBe(450);
  });

  describe("alert e-mails", () => {
    beforeEach(() => {
      vi.stubEnv("RESEND_API_KEY", "re_secret_key_value");
      vi.stubEnv("EMAIL_FROM", "Masla <alerts@example.test>");
      vi.stubEnv("OVERDUE_ALERT_EMAIL", "ops@example.test");
    });

    it("lists at most 50 links per e-mail and says how many more", async () => {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      fake.seed("authorities", [{ id: AUTH_A, name_en: "KMC", short_name: "KMC", contact_email: "kmc@example.test" }]);
      fake.rpcResults.run_overdue_check = Array.from({ length: 120 }, (_, i) => ({ complaint_id: uuid(i + 1), authority_id: AUTH_A, kind: "overdue" }));

      await call();
      expect(fetchMock).toHaveBeenCalledTimes(1); // one e-mail per authority, not per complaint
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent.subject).toContain("120");
      expect(sent.text.match(/https:\/\/example\.test\/en\/complaint\//g)).toHaveLength(50);
      expect(sent.text).toContain("... and 70 more");
    });

    it("every call to the mail service has a timeout, and a hanging service only costs that one e-mail", async () => {
      const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
        expect(init.signal).toBeInstanceOf(AbortSignal);
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      });
      vi.stubGlobal("fetch", fetchMock);
      fake.rpcResults.run_overdue_check = [{ complaint_id: uuid(1), authority_id: null, kind: "overdue" }];

      const res = await call();
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ ok: true, emailsSent: 0, emailsSkipped: 1 });
    });

    it("stops sending when the e-mail time budget is used up; the rest is counted as skipped", async () => {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      fake.seed("authorities", [
        { id: AUTH_A, name_en: "A", short_name: "A", contact_email: "a@example.test" },
        { id: AUTH_B, name_en: "B", short_name: "B", contact_email: "b@example.test" },
      ]);
      fake.rpcResults.run_overdue_check = [
        { complaint_id: uuid(1), authority_id: AUTH_A, kind: "overdue" },
        { complaint_id: uuid(2), authority_id: AUTH_B, kind: "overdue" },
      ];
      let clock = 1_800_000_000_000;
      vi.spyOn(Date, "now").mockImplementation(() => (clock += 20_000)); // every look at the clock = 20 s later

      const body = await (await call()).json();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(body).toMatchObject({ emailsSent: 1, emailsSkipped: 1 });
    });

    it("an authority name with line breaks cannot break the subject line", async () => {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      fake.seed("authorities", [{ id: AUTH_A, name_en: "KMC\r\nBcc: evil@example.test", short_name: "KMC", contact_email: "kmc@example.test" }]);
      fake.rpcResults.run_overdue_check = [{ complaint_id: uuid(1), authority_id: AUTH_A, kind: "overdue" }];

      await call();
      const sent = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(sent.subject).not.toMatch(/[\r\n]/);
      expect(sent.text.split("\n")[0]).not.toMatch(/[\r]/);
    });

    it("the API key and the cron secret never reach the logs", async () => {
      const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: "validation_error", message: "bad from address" }), { status: 422 }));
      vi.stubGlobal("fetch", fetchMock);
      fake.rpcResults.run_overdue_check = [{ complaint_id: uuid(1), authority_id: null, kind: "overdue" }];

      await call();
      const logged = JSON.stringify([...(console.error as ReturnType<typeof vi.fn>).mock.calls, ...(console.log as ReturnType<typeof vi.fn>).mock.calls]);
      expect(logged).toContain("bad from address");
      expect(logged).not.toContain("re_secret_key_value");
      expect(logged).not.toContain(SECRET);
    });
  });

  it("a crash answers a fixed 500, logs only the message (no error object) and is not cached", async () => {
    state.fake = {
      rpc: () => {
        throw Object.assign(new Error("db exploded"), { request: { headers: { authorization: "Bearer service-role-key-value" } } });
      },
    };
    const res = await call();
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: false, error: "Cron job failed.", code: "SERVER_ERROR" });
    const logged = (console.error as ReturnType<typeof vi.fn>).mock.calls.flat();
    expect(logged.every((part) => typeof part === "string")).toBe(true);
    expect(JSON.stringify(logged)).not.toContain("service-role-key-value");
  });
});

/* ------------------------------------------------------------------ *
 * 4) Reverse geocoder
 * ------------------------------------------------------------------ */

async function freshGeocoder() {
  vi.resetModules();
  return (await import("@/lib/geocode")).reverseGeocode;
}

const nominatimAnswer = (address: unknown, init: ResponseInit = { status: 200 }) => new Response(JSON.stringify({ address }), init);

describe("SEC-4 reverseGeocode", () => {
  it("asks only the fixed Nominatim host, with a User-Agent, a timeout, no redirects, and ~100 m rounded coordinates", async () => {
    const fetchMock = vi.fn(async () => nominatimAnswer({ suburb: "Gulshan-e-Iqbal", city_district: "Gulshan Town" }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    const reverseGeocode = await freshGeocoder();

    expect(await reverseGeocode(24.860714, 67.001136)).toEqual({ area: "Gulshan-e-Iqbal", town: "Gulshan Town" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.origin).toBe("https://nominatim.openstreetmap.org");
    expect(url.pathname).toBe("/reverse");
    expect(url.searchParams.get("lat")).toBe("24.861"); // the exact pin never leaves the server
    expect(url.searchParams.get("lon")).toBe("67.001");
    expect((init.headers as Record<string, string>)["User-Agent"]).toContain("Masla-e-Karachi");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.redirect).toBe("error");
  });

  it("does not make a request for numbers that are not a position", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const reverseGeocode = await freshGeocoder();
    for (const [lat, lng] of [[NaN, 67], [24, Infinity], [91, 67], [24, -181], [-Infinity, 0]]) {
      expect(await reverseGeocode(lat, lng)).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("caches a good answer for the whole ~100 m cell", async () => {
    const fetchMock = vi.fn(async () => nominatimAnswer({ suburb: "Clifton" }));
    vi.stubGlobal("fetch", fetchMock);
    const reverseGeocode = await freshGeocoder();
    await reverseGeocode(24.8101, 67.0301);
    await reverseGeocode(24.8103, 67.0299); // same cell
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await reverseGeocode(24.9, 67.1); // other place
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one request between identical lookups at the same moment", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fetchMock = vi.fn(async () => {
      await gate;
      return nominatimAnswer({ suburb: "Saddar" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const reverseGeocode = await freshGeocoder();
    const both = Promise.all([reverseGeocode(24.8607, 67.0099), reverseGeocode(24.8607, 67.0099)]);
    release();
    const [a, b] = await both;
    expect(a).toEqual(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("after a failure it waits a minute before asking for the same place again (Nominatim's 1 request/second rule), then retries", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-15T10:00:00Z"));
    const fetchMock = vi.fn(async () => new Response("busy", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const reverseGeocode = await freshGeocoder();

    expect(await reverseGeocode(24.85, 67.0)).toBeNull();
    expect(await reverseGeocode(24.85, 67.0)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-10-15T10:01:05Z"));
    fetchMock.mockImplementation(async () => nominatimAnswer({ suburb: "Korangi" }));
    expect(await reverseGeocode(24.85, 67.0)).toEqual({ area: "Korangi", town: "Korangi" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a network error or timeout gives null, never an exception", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("timeout", "TimeoutError"))));
    const reverseGeocode = await freshGeocoder();
    await expect(reverseGeocode(24.7, 67.1)).resolves.toBeNull();
  });

  it("refuses an answer that is too big (declared or streamed)", async () => {
    const reverseGeocode = await freshGeocoder();

    vi.stubGlobal("fetch", vi.fn(async () => nominatimAnswer({ suburb: "X" }, { status: 200, headers: { "content-length": String(5 * 1024 * 1024) } })));
    expect(await reverseGeocode(24.71, 67.11)).toBeNull();

    const huge = JSON.stringify({ address: { suburb: "Big" }, padding: "x".repeat(64 * 1024) });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(huge, { status: 200 })));
    expect(await reverseGeocode(24.72, 67.12)).toBeNull();
  });

  it.each([
    ["not JSON", "<html>blocked</html>"],
    ["JSON null", "null"],
    ["a list", "[1,2,3]"],
    ["address is a string", JSON.stringify({ address: "Gulshan" })],
    ["address is a list", JSON.stringify({ address: ["Gulshan"] })],
    ["address is null", JSON.stringify({ address: null })],
    ["fields are not text", JSON.stringify({ address: { suburb: { x: 1 }, city: 42 } })],
    ["empty address", JSON.stringify({ address: {} })],
  ])("treats a wrongly shaped answer (%s) as 'no name'", async (_label, body) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
    const reverseGeocode = await freshGeocoder();
    await expect(reverseGeocode(24.73, 67.13)).resolves.toBeNull();
  });

  it("cleans control characters and limits the length of the names", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => nominatimAnswer({ suburb: "Nazimabad\r\nBlock 4", city_district: "T".repeat(500) })));
    const reverseGeocode = await freshGeocoder();
    const place = await reverseGeocode(24.74, 67.14);
    expect(place?.area).toBe("Nazimabad  Block 4");
    expect(place?.town).toHaveLength(80);
  });
});

describe("SEC-4 storage buckets (supabase/policies.sql)", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/policies.sql"), "utf8");

  /** The values list of the insert into storage.buckets for one bucket id. */
  const bucketValues = (id: string) => {
    const match = sql.match(new RegExp(`insert into storage\\.buckets[^;]*?values \\(\\s*'${id}',[^;]*?\\)\\s*on conflict`, "s"));
    expect(match, `bucket ${id} not found in policies.sql`).not.toBeNull();
    return match![0];
  };

  it.each(["complaint-media", "complaint-media-private"])("%s accepts only image/jpeg up to 4 MB", (id) => {
    const values = bucketValues(id);
    expect(values).toContain("4194304");
    expect(values).toContain("array['image/jpeg']");
    expect(values).not.toMatch(/video\//);
    expect(values).not.toContain("15728640");
  });

  it("keeps the public / private flags and stays safe to run many times", () => {
    expect(bucketValues("complaint-media")).toMatch(/'complaint-media',\s*true/);
    expect(bucketValues("complaint-media-private")).toMatch(/'complaint-media-private',\s*false/);
    expect(sql.match(/on conflict \(id\) do update/g)).toHaveLength(2);
    expect(sql).toContain("allowed_mime_types = excluded.allowed_mime_types");
    expect(sql).toContain("file_size_limit = excluded.file_size_limit");
  });

  it("the code only ever uploads JPEG: videos are refused by default and the output type is image/jpeg", async () => {
    const photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#808080" } }).png().toBuffer();
    const out = await processMedia(asFile(photo, "a.png", "image/png"));
    expect(out.contentType).toBe("image/jpeg");
    expect(out.isVideo).toBe(false);
    await expect(processMedia(asFile(Buffer.from("x"), "v.mp4", "video/mp4"))).rejects.toThrow(/Videos are not accepted/);
  });
});
