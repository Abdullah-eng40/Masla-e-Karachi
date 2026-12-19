import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import { isIP } from "net";

/**
 * Anonymous voter identity for community votes (/api/affected).
 *
 * voter hash = HMAC(voterKey, anonymous device id)
 *
 * - The device id lives in an httpOnly, signed cookie (no login needed).
 * - The IP is NOT part of the voter identity: switching between wifi and mobile data must not
 *   create a second voter. Clearing cookies still gives a new device id, but only a few new
 *   devices per IP per day are accepted (NEW_DEVICES_PER_IP_PER_DAY in voting.ts) and every vote
 *   needs a human check.
 * - The key is DIFFERENT from the reporter hashes in tracking-code.ts: it is
 *   VOTER_HASH_SECRET if set, otherwise derived from TRACKING_CODE_SECRET with
 *   a separate label. So a vote can never be linked to a report.
 * - Only the resulting hash is stored (in complaint_votes.voter_hash).
 */

export const DEVICE_COOKIE = "mek_did";
export const DEVICE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** A VOTER_HASH_SECRET shorter than this is a mistake (for example a copied placeholder): refuse it, do not use it silently. */
const MIN_EXPLICIT_SECRET_LENGTH = 32;

function voterKey(): Buffer {
  const explicit = process.env.VOTER_HASH_SECRET;
  if (explicit) {
    if (explicit.length < MIN_EXPLICIT_SECRET_LENGTH) {
      throw new Error(`VOTER_HASH_SECRET is too short (use at least ${MIN_EXPLICIT_SECRET_LENGTH} characters, e.g. openssl rand -hex 32), or leave it empty.`);
    }
    return Buffer.from(explicit);
  }

  const base = process.env.TRACKING_CODE_SECRET;
  if (!base) {
    throw new Error("TRACKING_CODE_SECRET is not set. Add it to .env.local (VOTER_HASH_SECRET is optional).");
  }
  return createHmac("sha256", base).update("mek:voter-identity:v1").digest();
}

function sign(deviceId: string): string {
  return createHmac("sha256", voterKey()).update(`device:${deviceId}`).digest("base64url");
}

const DEVICE_COOKIE_REGEX = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

/** Returns the device id when the cookie value is present AND correctly signed, otherwise null. */
export function readDeviceId(cookieValue: string | undefined | null): string | null {
  if (!cookieValue) return null;
  const match = DEVICE_COOKIE_REGEX.exec(cookieValue);
  if (!match) return null;
  const expected = Buffer.from(sign(match[1]));
  const given = Buffer.from(match[2]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return match[1];
}

/** A fresh device id and the signed cookie value to hand to the browser. */
export function createDeviceCookie(): { deviceId: string; cookieValue: string } {
  const deviceId = randomUUID();
  return { deviceId, cookieValue: `${deviceId}.${sign(deviceId)}` };
}

export function voterHash(deviceId: string): string {
  return createHmac("sha256", voterKey()).update(`voter:${deviceId}`).digest("hex");
}

/**
 * The part of an IP address that counts as "one connection" for vote limits.
 * IPv4: the address. IPv6: only the first 64 bits (the /64 prefix), because one home or phone
 * connection owns a whole /64 (billions of addresses). Counting the full address would let one person
 * switch to a new "IP" on every request and never meet a limit.
 * An IPv4 address written as IPv6 (::ffff:1.2.3.4) counts as that IPv4 address. Anything else is returned unchanged.
 */
export function voteNetworkOf(ip: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];
  if (isIP(ip) !== 6) return ip;

  // Expand "::" into the missing zero groups, then keep the first four groups.
  const [head, tail = ""] = ip.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  if (tailGroups.some((g) => g.includes("."))) return ip; // embedded IPv4 in another form: leave as is
  const missing = ip.includes("::") ? 8 - headGroups.length - tailGroups.length : 0;
  const groups = [...headGroups, ...Array(Math.max(0, missing)).fill("0"), ...tailGroups];
  if (groups.length !== 8) return ip;
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Hash of the IP for vote rate limiting only (different from the reporter's hashIp). IPv6 is counted per /64. */
export function voteIpKey(ip: string): string {
  return createHmac("sha256", voterKey()).update(`ratelimit-ip:${voteNetworkOf(ip)}`).digest("hex");
}
