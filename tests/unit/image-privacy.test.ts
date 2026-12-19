import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_MEDIA_BYTES, processMedia, scrubVideoLocation } from "@/lib/image";

/* ---------- helpers to build fixtures at test time (no binary files in the repo) ---------- */

const XYZ = Buffer.from([0xa9, 0x78, 0x79, 0x7a]); // "(c)xyz" box type

function box(type: string | Buffer, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  (typeof type === "string" ? Buffer.from(type, "latin1") : type).copy(header, 4);
  return Buffer.concat([header, payload]);
}

const GPS_TEXT = "+24.8607+067.0011/";

function fakeMp4(): { file: Buffer; mdatPayload: Buffer } {
  const mdatPayload = Buffer.concat([Buffer.from("loci"), XYZ, Buffer.from("real video bytes"), Buffer.alloc(32, 7)]);
  const udta = box("udta", Buffer.concat([box(XYZ, Buffer.from(GPS_TEXT)), box("loci", Buffer.from("3gpp-location-data"))]));
  const moov = box("moov", Buffer.concat([box("mvhd", Buffer.alloc(100, 0x11)), udta]));
  const ftyp = box("ftyp", Buffer.from("isom0000isomiso2"));
  return { file: Buffer.concat([ftyp, moov, box("mdat", mdatPayload)]), mdatPayload };
}

const asFile = (data: Buffer | Uint8Array, name: string, type: string) => new File([new Uint8Array(data)], name, { type });

/* ---------- photos: EXIF must be gone ---------- */

describe("processMedia - photos", () => {
  async function photoWithExif(width = 2400, height = 1200) {
    return sharp({ create: { width, height, channels: 3, background: "#7a8b9c" } })
      .jpeg()
      .withExif({
        IFD0: { Make: "SecretPhoneMaker", Model: "SecretModel-9", DateTime: "2026:09:28 10:11:12" },
        IFD3: {
          GPSLatitudeRef: "N",
          GPSLatitude: "24/1 51/1 30/1",
          GPSLongitudeRef: "E",
          GPSLongitude: "67/1 0/1 30/1",
        },
      })
      .toBuffer();
  }

  it("fixture really contains EXIF (so the test below proves something)", async () => {
    const input = await photoWithExif();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    expect(input.includes(Buffer.from("SecretPhoneMaker"))).toBe(true);
  });

  it("strips EXIF (GPS, phone model, time) from the stored photo", async () => {
    const input = await photoWithExif();
    const out = await processMedia(asFile(input, "photo.jpg", "image/jpeg"));

    expect((await sharp(out.buffer).metadata()).exif).toBeUndefined();
    expect(out.buffer.includes(Buffer.from("SecretPhoneMaker"))).toBe(false);
    expect(out.buffer.includes(Buffer.from("SecretModel-9"))).toBe(false);
    expect(out.buffer.includes(Buffer.from("Exif"))).toBe(false);
    expect(out).toMatchObject({ contentType: "image/jpeg", extension: "jpg", isVideo: false });
  });

  it("shrinks big photos to 1600px on the long edge and never enlarges small ones", async () => {
    const big = await processMedia(asFile(await photoWithExif(2400, 1200), "big.jpg", "image/jpeg"));
    const bigMeta = await sharp(big.buffer).metadata();
    expect([bigMeta.width, bigMeta.height]).toEqual([1600, 800]);

    const small = await processMedia(asFile(await photoWithExif(300, 200), "small.jpg", "image/jpeg"));
    const smallMeta = await sharp(small.buffer).metadata();
    expect([smallMeta.width, smallMeta.height]).toEqual([300, 200]);
  });

  it("applies the EXIF rotation before dropping it, so the photo is not left sideways", async () => {
    const sideways = await sharp({ create: { width: 200, height: 100, channels: 3, background: "#123456" } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await processMedia(asFile(sideways, "rot.jpg", "image/jpeg"));
    const meta = await sharp(out.buffer).metadata();
    expect([meta.width, meta.height]).toEqual([100, 200]);
    expect(meta.orientation).toBeUndefined();
  });

  it("converts PNG to JPEG", async () => {
    const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#ff0000" } }).png().toBuffer();
    const out = await processMedia(asFile(png, "p.png", "image/png"));
    expect((await sharp(out.buffer).metadata()).format).toBe("jpeg");
  });
});

describe("processMedia - rejected files", () => {
  it("rejects an empty file", async () => {
    await expect(processMedia(asFile(Buffer.alloc(0), "a.jpg", "image/jpeg"))).rejects.toThrow("File is empty.");
  });

  it("rejects a file over 4 MB", async () => {
    const tooBig = new File([new Uint8Array(MAX_MEDIA_BYTES + 1)], "huge.jpg", { type: "image/jpeg" });
    await expect(processMedia(tooBig)).rejects.toThrow("File exceeds the 4MB limit.");
  });

  it("rejects files that are neither image nor video", async () => {
    await expect(processMedia(asFile(Buffer.from("hello"), "a.pdf", "application/pdf"))).rejects.toThrow(/Unsupported file type/);
  });

  it("rejects text that only CLAIMS to be an image", async () => {
    await expect(processMedia(asFile(Buffer.from("not an image at all"), "a.jpg", "image/jpeg"))).rejects.toThrow(
      /could not be read/
    );
  });

  it("rejects video formats other than MP4/MOV", async () => {
    await expect(processMedia(asFile(fakeMp4().file, "a.webm", "video/webm"), { allowVideo: true })).rejects.toThrow(/Unsupported video format/);
  });

  it("rejects a video whose bytes are not really MP4/MOV", async () => {
    await expect(processMedia(asFile(Buffer.from("this is not a video file"), "a.mp4", "video/mp4"), { allowVideo: true })).rejects.toThrow(
      /not a valid MP4\/MOV/
    );
  });
});

/* ---------- videos: GPS boxes must be blanked, the rest must stay playable ---------- */

describe("scrubVideoLocation / processMedia - videos", () => {
  it("blanks the GPS boxes, keeps the size, and never touches the video data", () => {
    const { file, mdatPayload } = fakeMp4();
    const out = scrubVideoLocation(file);

    expect(out.length).toBe(file.length); // every offset in the file stays valid
    expect(out.includes(Buffer.from(GPS_TEXT))).toBe(false);
    expect(out.includes(Buffer.from("3gpp-location-data"))).toBe(false);
    expect(out.includes(mdatPayload)).toBe(true); // "loci"/"(c)xyz" inside real video data is left alone
    expect(file.includes(Buffer.from(GPS_TEXT))).toBe(true); // the input buffer itself is not modified
  });

  it("turns the location boxes into empty 'free' boxes", () => {
    const out = scrubVideoLocation(fakeMp4().file);
    const text = out.toString("latin1");
    expect(text.includes("loci\u0000")).toBe(false); // no location box header left ("loci" only survives inside mdat)
    expect(text.split("free").length - 1).toBe(2); // the two blanked boxes
  });

  it("processMedia accepts a clean MP4 and returns the scrubbed copy", async () => {
    const out = await processMedia(asFile(fakeMp4().file, "clip.mp4", "video/mp4"), { allowVideo: true });
    expect(out).toMatchObject({ contentType: "video/mp4", extension: "mp4", isVideo: true });
    expect(out.buffer.includes(Buffer.from(GPS_TEXT))).toBe(false);
  });

  it("keeps .mov as video/quicktime", async () => {
    const out = await processMedia(asFile(fakeMp4().file, "clip.mov", "video/quicktime"), { allowVideo: true });
    expect(out).toMatchObject({ contentType: "video/quicktime", extension: "mov" });
  });

  it("refuses videos completely unless the caller opts in (photos only)", async () => {
    await expect(processMedia(asFile(fakeMp4().file, "clip.mp4", "video/mp4"))).rejects.toThrow(/Videos are not accepted/);
    await expect(processMedia(asFile(fakeMp4().file, "clip.mov", "video/quicktime"))).rejects.toThrow(/Videos are not accepted/);
  });

  it("refuses a truncated MP4 instead of storing an unchecked file", () => {
    const { file } = fakeMp4();
    expect(() => scrubVideoLocation(file.subarray(0, file.length - 20))).toThrow(/not a valid MP4\/MOV/);
  });

  it("refuses an MP4 that has no moov box", () => {
    const noMoov = Buffer.concat([box("ftyp", Buffer.from("isom0000isomiso2")), box("mdat", Buffer.alloc(40))]);
    expect(() => scrubVideoLocation(noMoov)).toThrow(/not a valid MP4\/MOV/);
  });
});
