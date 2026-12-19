import { createHmac, randomInt } from "crypto";
import { isIP } from "net";
import { safeEqual } from "@/lib/secure-compare";

// Same charset ReportForm.tsx uses client-side - no 0/O/1/I, avoids
// characters people confuse when copying the code down by hand.
// 32 characters -> a code has 6 random characters -> 32^6 = 1,073,741,824 possibilities.
const CHARSET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const TRACKING_CODE_REGEX =
  /^MEK-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{2}$/;

function randomSegment(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CHARSET[randomInt(0, CHARSET.length)];
  }
  return out;
}

/** Server-side generator - same "MEK-XXXX-XX" shape as ReportForm.tsx's client-side one. */
export function generateTrackingCode(): string {
  return `MEK-${randomSegment(4)}-${randomSegment(2)}`;
}

export function isValidTrackingCode(code: string): boolean {
  return TRACKING_CODE_REGEX.test(code);
}

/** Every hash gets its OWN key, derived from the one master secret + a purpose label. */
type HashPurpose = "tracking-code" | "ip-hash";

function getMasterSecret(): string {
  const secret = process.env.TRACKING_CODE_SECRET;
  if (!secret) {
    throw new Error("TRACKING_CODE_SECRET is not set. Add it to .env.local (any long random string).");
  }
  if (process.env.NODE_ENV === "production" && secret.length < 16) {
    throw new Error("TRACKING_CODE_SECRET is too short. Use at least 16 characters (openssl rand -hex 32).");
  }
  return secret;
}

/**
 * Purpose-specific key = HMAC(master, "mek:v2:<purpose>").
 * The tracking-code hash and the IP hash therefore never share a key: if one
 * kind of hash is ever brute-forced, the others stay safe. (The voter
 * identity in voter.ts uses its own, separate derivation.)
 */
function purposeKey(purpose: HashPurpose): Buffer {
  return createHmac("sha256", getMasterSecret()).update(`mek:v2:${purpose}`).digest();
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Only a hash of the tracking code is
 * ever stored - never the plain code - so nobody reading the database can
 * learn a reporter's code. HMAC (not plain SHA-256) so the hash can't be
 * brute-forced offline without the server secret.
 */
export function hashTrackingCode(code: string): string {
  return createHmac("sha256", purposeKey("tracking-code")).update(normalizeCode(code)).digest("hex");
}

/** Constant-time check of a plain code against a stored hash. */
export function verifyTrackingCode(code: string, storedHash: string): boolean {
  return safeEqual(hashTrackingCode(code), storedHash);
}

/** The salt that changes every UTC day, e.g. "2026-09-28". */
function dailySalt(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * The reporter's IP is never stored
 * directly, only a hash - used purely for spam/rate-limiting, never to
 * identify anyone.
 *
 * The hash includes the UTC date, so the same IP gives a DIFFERENT hash every
 * day. Old hashes cannot be linked to new ones, and a leaked table says
 * nothing about who came back tomorrow. Side effect: per-IP counters restart
 * at 00:00 UTC (05:00 in Karachi) - accepted for privacy.
 */
export function hashIp(ip: string, now: Date = new Date()): string {
  return createHmac("sha256", purposeKey("ip-hash")).update(`${dailySalt(now)}|${ip.trim().toLowerCase()}`).digest("hex");
}

function cleanIp(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0].trim();
  return isIP(first) ? first : null;
}

/**
 * Stand-in for "we could not tell who this is". It is NOT an IP address, so it can never be
 * confused with a real visitor (or with the old "0.0.0.0"), and callers can recognise it with isUnknownIp().
 */
export const UNKNOWN_IP = "unknown";

export function isUnknownIp(ip: string): boolean {
  return ip === UNKNOWN_IP;
}

/**
 * The visitor's IP, used only for rate limits and spam control.
 *
 * Production: ONLY `x-vercel-forwarded-for` is trusted. Vercel sets it itself and overwrites any value
 * the visitor sends. `x-forwarded-for` and `x-real-ip` are NOT trusted there: anyone can write them
 * in their own request, which would let them pick a new rate-limit bucket on every call.
 * If the header is missing (the app is not behind Vercel) or is not a valid IP, the result is
 * UNKNOWN_IP: everyone without a trusted IP shares ONE bucket, and a spoofed header cannot leave it.
 *
 * Development and tests (NODE_ENV is not "production"): `x-forwarded-for` / `x-real-ip` are accepted
 * so a local developer or a unit test can pretend to be different visitors.
 *
 * OPTIONAL, only for hosting outside Vercel: set TRUSTED_IP_HEADER to the ONE header your host or proxy
 * writes itself (for example `cf-connecting-ip` behind Cloudflare). When it is set, ONLY that header is
 * read and the Vercel header is ignored (a visitor could write it on another host). `x-forwarded-for` is
 * refused as a value because its first entry is written by the visitor. Leave it empty on Vercel.
 */
const TRUSTED_IP_HEADER_RE = /^[a-z0-9-]+$/i;

function trustedIpHeaderName(): string | null {
  const name = (process.env.TRUSTED_IP_HEADER ?? "").trim().toLowerCase();
  if (!name || !TRUSTED_IP_HEADER_RE.test(name) || name === "x-forwarded-for") return null;
  return name;
}

// One warning per server instance (module-level), so a busy site does not fill its log.
let warnedUnknownIp = false;

/**
 * Returns UNKNOWN_IP. In production it first logs ONE warning per server instance, because then every
 * visitor shares a single rate-limit bucket and one spammer could block everybody. The message never
 * contains an IP address or a header value.
 */
function unknownIp(): string {
  if (process.env.NODE_ENV === "production" && !warnedUnknownIp) {
    warnedUnknownIp = true;
    console.warn(
      "[client-ip] The visitor IP could not be determined, so all visitors share ONE rate-limit bucket. " +
        "On Vercel this should not happen (check the request really comes through Vercel). " +
        "On another host set TRUSTED_IP_HEADER to the one header your proxy writes itself " +
        "(for example cf-connecting-ip behind Cloudflare). See .env.example, \"Hosting checklist\"."
    );
  }
  return UNKNOWN_IP;
}

export function getClientIp(headers: Headers): string {
  const trusted = trustedIpHeaderName();
  if (trusted) return cleanIp(headers.get(trusted)) ?? unknownIp();

  const vercelIp = cleanIp(headers.get("x-vercel-forwarded-for"));
  if (vercelIp) return vercelIp;

  if (process.env.NODE_ENV !== "production") {
    const devIp = cleanIp(headers.get("x-forwarded-for")) ?? cleanIp(headers.get("x-real-ip"));
    if (devIp) return devIp;
  }

  return unknownIp();
}
