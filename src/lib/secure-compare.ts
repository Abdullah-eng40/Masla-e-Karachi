import { createHash, timingSafeEqual } from "crypto";

/**
 * Constant-time string comparison. Both sides are hashed first, so the two
 * buffers always have the same length and length differences leak nothing.
 */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
