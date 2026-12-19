import { isIP } from "net";

/**
 * Server-side Cloudflare Turnstile check. The browser token is worthless until
 * Cloudflare confirms it here.
 *  - "ok"             token accepted (or dev mode without a secret key)
 *  - "failed"         missing / invalid / already used token
 *  - "not_configured" production without TURNSTILE_SECRET_KEY (fail closed)
 *  - "unavailable"    Cloudflare could not be reached in time (fail closed)
 */
export type TurnstileResult = "ok" | "failed" | "not_configured" | "unavailable";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5000;
const MAX_TOKEN_LENGTH = 2048;

export async function verifyTurnstile(token: unknown, ip: string): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // Local development without keys: the form runs in "dev-bypass" mode too.
    return process.env.NODE_ENV === "production" ? "not_configured" : "ok";
  }
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return "failed";

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (isIP(ip)) body.set("remoteip", ip); // skipped for "unknown" (not an address)
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!res.ok) return "unavailable";
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    return data?.success === true ? "ok" : "failed";
  } catch (err) {
    console.error("turnstile verify failed:", err instanceof Error ? err.message : err);
    return "unavailable";
  }
}
