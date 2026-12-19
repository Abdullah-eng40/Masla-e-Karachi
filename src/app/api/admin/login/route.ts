import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit, peekRateLimit, recordRateLimit } from "@/lib/rate-limit";
import {
  ADMIN_COOKIE,
  burnPasswordCheck,
  createSessionToken,
  isAdminConfigured,
  isSameOrigin,
  sessionCookieOptions,
  verifyPassword,
  writeAudit,
} from "@/lib/admin-auth";

export const runtime = "nodejs";

// Sign-in answers (also the cookie one) are never kept by a browser or a proxy.
const NO_STORE = { "Cache-Control": "no-store" } as const;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/** A login body is two short strings (each at most 200 characters). 2 KB is far more than enough. */
const MAX_BODY_BYTES = 2048;

/** Reads the JSON body with a hard size limit, also when the sender does not announce a length. Null when unusable. */
async function readLoginBody(request: NextRequest): Promise<{ email?: unknown; password?: unknown } | "TOO_LARGE" | null> {
  const announced = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(announced) && announced > MAX_BODY_BYTES) return "TOO_LARGE";
  const raw = await request.text().catch(() => "");
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return "TOO_LARGE";
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { email?: unknown; password?: unknown }) : null;
  } catch {
    return null;
  }
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

/**
 * POST /api/admin/login { email, password }.
 *
 * Limits (all answer 429, or 503 when the limiter itself is broken, so it fails closed):
 *  1. Per IP: 10 attempts per 15 minutes, counted BEFORE the password is checked (as before).
 *  2. Per e-mail AND IP: 5 FAILED attempts per 15 minutes (key admin-login-fail:<emailHash>:<ipHash>).
 *  3. Safety net per e-mail: 60 FAILED attempts per hour from everywhere (key admin-login-fail-email:<emailHash>).
 * Limits 2 and 3 are only READ (peek) before the password is checked and only written AFTER a failed attempt, so a
 * correct password never uses up the failure allowance. Someone who only knows the admin's e-mail can therefore block
 * only their own IP, never the real admin on another IP. A single IP cannot reach limit 3 either (limit 1 allows
 * at most 40 attempts per hour per IP). Only hashes of the e-mail and the IP are used as keys.
 * A wrong e-mail and a wrong password give the same answer and both count as a failed attempt.
 * On success a signed httpOnly cookie is set. The body is limited to 2 KB, and every answer is Cache-Control: no-store.
 */
export async function POST(request: NextRequest) {
  try {
    if (!isAdminConfigured()) return fail(503, "NOT_CONFIGURED", "Admin access is not set up on this server.");
    if (!isSameOrigin(request)) return fail(403, "FORBIDDEN_ORIGIN", "Request not allowed.");

    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));
    const limit = await checkRateLimit(supabase, { key: `admin-login:${ipHash}`, limit: 10, windowMs: FIFTEEN_MINUTES });
    if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "RATE_LIMITED", "Too many attempts. Try again later.");

    const body = await readLoginBody(request);
    if (body === "TOO_LARGE") return fail(413, "INVALID_LOGIN", "Request too large.");
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password || email.length > 200 || password.length > 200) {
      return fail(400, "INVALID_LOGIN", "E-mail and password are required.");
    }

    // Failure limits: same limits and same answer whether or not the e-mail exists. Read-only here.
    const emailHash = createHash("sha256").update(email).digest("hex");
    const pairKey = `admin-login-fail:${emailHash}:${ipHash}`;
    const emailKey = `admin-login-fail-email:${emailHash}`;
    const pairLimit = await peekRateLimit(supabase, { key: pairKey, limit: 5, windowMs: FIFTEEN_MINUTES });
    const emailLimit = await peekRateLimit(supabase, { key: emailKey, limit: 60, windowMs: ONE_HOUR });
    if (pairLimit.unavailable || emailLimit.unavailable) return fail(503, "RATE_LIMITED", "Too many attempts. Try again later.");
    if (!pairLimit.allowed || !emailLimit.allowed) return fail(429, "RATE_LIMITED", "Too many attempts. Try again later.");

    // A failed attempt (unknown e-mail, deactivated account or wrong password) uses up the failure allowance.
    const failed = async () => {
      const recorded = await Promise.all([recordRateLimit(supabase, pairKey), recordRateLimit(supabase, emailKey)]);
      if (recorded.some((id) => id === null)) return fail(503, "RATE_LIMITED", "Too many attempts. Try again later.");
      return fail(401, "INVALID_LOGIN", "Wrong e-mail or password.");
    };

    const { data, error } = await supabase
      .from("admin_users")
      .select("id, email, role, password_hash, is_active")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;

    if (!data || !data.is_active) {
      burnPasswordCheck(password);
      return failed();
    }
    if (!verifyPassword(password, data.password_hash)) {
      return failed();
    }

    const token = createSessionToken(data);
    if (!token) return fail(503, "NOT_CONFIGURED", "Admin access is not set up on this server.");

    const admin = { id: data.id as string, email: data.email as string, role: data.role };
    await supabase.from("admin_users").update({ last_login_at: new Date().toISOString() }).eq("id", admin.id);
    await writeAudit(supabase, admin, "login");

    const response = NextResponse.json({ ok: true, admin: { email: admin.email, role: admin.role } }, { headers: NO_STORE });
    response.cookies.set(ADMIN_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (err) {
    console.error("POST /api/admin/login failed:", err);
    return fail(500, "SERVER_ERROR", "Could not sign in.");
  }
}
