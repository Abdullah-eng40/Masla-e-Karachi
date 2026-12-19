// Client-side photo shrinking so the upload fits the Vercel body limit (~4.5 MB).
// Re-encoding through a canvas also drops EXIF/GPS data before anything leaves the phone.

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // the compressed photo must fit under this (same as MAX_MEDIA_BYTES on the server)
export const MAX_IMAGE_INPUT_BYTES = 25 * 1024 * 1024; // refuse absurdly large originals

// Tried in order until the result fits MAX_UPLOAD_BYTES: [longest edge px, JPEG quality].
const ATTEMPTS: ReadonlyArray<readonly [number, number]> = [
  [1600, 0.75],
  [1280, 0.65],
  [1024, 0.55],
];

/** Scales width/height down so the longest edge is at most `maxEdge` (never scales up). */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" applies the EXIF rotation so portrait phone photos are not sideways.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // fall through to the <img> decoder
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode failed"));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob returned null"))),
      "image/jpeg",
      quality
    );
  });
}

/** Shrinks a photo to a JPEG (max ~1600px, quality 0.75). Throws if it cannot be decoded or stays too big. */
export async function compressImage(file: File): Promise<File> {
  const decoded = await decode(file);
  try {
    if (!decoded.width || !decoded.height) throw new Error("empty image");

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d canvas");

    for (const [maxEdge, quality] of ATTEMPTS) {
      const { width, height } = fitWithin(decoded.width, decoded.height, maxEdge);
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff"; // JPEG has no transparency (PNG screenshots)
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(decoded.source, 0, 0, width, height);

      const blob = await canvasToJpeg(canvas, quality);
      if (blob.size <= MAX_UPLOAD_BYTES) {
        const baseName = file.name.replace(/\.[^./\\]+$/, "") || "photo";
        canvas.width = canvas.height = 0; // release canvas memory
        return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
      }
    }
    canvas.width = canvas.height = 0;
    throw new Error("still too large after compression");
  } finally {
    decoded.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
