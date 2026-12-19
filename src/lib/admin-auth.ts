import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare";

/**
 * Admin / moderator login.
 * - Accounts live in the admin_users table; passwords are stored as scrypt hashes only.
 * - A login sets a signed, httpOnly cookie. The signature also covers a fingerprint of the
 *   stored password hash, so changing a password or deactivating the account ends old sessions.
 * - Logout sets admin_users.sessions_valid_after = now(); a cookie issued before that is refused.
 * - Every admin API call goes through requireAdmin(), which re-reads the account from the database.
 */

export const ADMIN_COOKIE = "mek_admin";
export const SESSION_MAX_AGE_S = 8 * 60 * 60;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const MIN_SECRET_LENGTH = 32;
/** A real cookie is about 130 characters; anything much longer is refused before any work is done. */
const MAX_TOKEN_LENGTH = 200;
/** Small allowance for clocks that differ a little, used only when checking that an expiry is not absurdly far ahead. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AdminRole = "moderator" | "admin";

export interface AdminUser {
  id: string;
  email: string;
  role: AdminRole;
}

interface AdminRow extends AdminUser {
  password_hash: string;
  is_active: boolean;
  // Migration 0014. Missing / null / unreadable (old DB, test fake) is treated as 'epoch', so nothing breaks.
  sessions_valid_after?: string | null;
}

// ----------------------------------------------------------------------------- passwords

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return ["scrypt", SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString("hex"), key.toString("hex")].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltHex, keyHex] = parts;
  const N = Number(n);
  const R = Number(r);
  const P = Number(p);
  if (![N, R, P].every((v) => Number.isInteger(v) && v > 0) || !/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]+$/i.test(keyHex)) {
    return false;
  }
  try {
    const expected = Buffer.from(keyHex, "hex");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, { N, r: R, p: P });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Spent on unknown e-mails so a wrong e-mail and a wrong password take about the same time. */
const DUMMY_HASH = hashPassword("not-a-real-password");
export function burnPasswordCheck(password: string): void {
  verifyPassword(password, DUMMY_HASH);
}

// ----------------------------------------------------------------------------- session cookie

function sessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export function isAdminConfigured(): boolean {
  return sessionSecret() !== null;
}

function fingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

function sign(secret: string, adminId: string, expiresAt: number, passwordHash: string): string {
  return createHmac("sha256", secret).update(`${adminId}.${expiresAt}.${fingerprint(passwordHash)}`).digest("hex");
}

export function createSessionToken(admin: { id: string; password_hash: string }, now: number = Date.now()): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiresAt = now + SESSION_MAX_AGE_S * 1000;
  return `${admin.id}.${expiresAt}.${sign(secret, admin.id, expiresAt, admin.password_hash)}`;
}

/**
 * Reads the admin id and expiry from a cookie value WITHOUT trusting it yet. The format is strict on purpose:
 * only one spelling of each part is accepted (digits only, no leading zero, for the expiry), so the same signed cookie cannot be
 * written in other forms such as "0x..." or "1e12" that still turn into the same number.
 */
function parseToken(token: string): { adminId: string; expiresAt: number; signature: string } | null {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [adminId, expires, signature] = parts;
  if (!UUID_RE.test(adminId) || !/^[1-9][0-9]{9,15}$/.test(expires) || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const expiresAt = Number(expires);
  if (!Number.isSafeInteger(expiresAt)) return null;
  return { adminId, expiresAt, signature };
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  };
}

// ----------------------------------------------------------------------------- request checks

/** Mutating requests must come from our own site (the cookie is also SameSite=Strict). */
export function isSameOrigin(request: NextRequest): boolean {
  // Browsers tell us who started the request. Anything other than our own site is refused (a missing header,
  // e.g. an old browser or a script, is still decided by the Origin check below).
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Sign-in answers (also the refusals) must never be kept by a browser, a shared computer or a proxy. */
function deny(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

type CookieCheck = { admin: AdminUser } | { status: number; code: string; error: string };

const UNAUTHORIZED = { status: 401, code: "UNAUTHORIZED", error: "Please sign in." } as const;

/** When a cookie was issued. Derived from its expiry (the cookie format has no separate issue time). */
function issuedAtOf(expiresAt: number): number {
  return expiresAt - SESSION_MAX_AGE_S * 1000;
}

/** Milliseconds of sessions_valid_after; anything missing or unreadable counts as 'epoch' (0). */
function validAfterMs(value: unknown): number {
  if (typeof value !== "string") return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Checks the session cookie of a request: signature, expiry, account still exists and is active,
 * password unchanged since issue, and not revoked by a logout. Throws nothing; a database problem
 * comes back as a 503 result. Does NOT look at the origin.
 */
async function checkAdminCookie(request: NextRequest, supabase: SupabaseClient, secret: string): Promise<CookieCheck> {
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  const parsed = token ? parseToken(token) : null;
  if (!parsed) return UNAUTHORIZED;
  const now = Date.now();
  // Expired, or an expiry further ahead than any cookie we ever issue (our own cookies last SESSION_MAX_AGE_S).
  if (parsed.expiresAt < now || parsed.expiresAt > now + SESSION_MAX_AGE_S * 1000 + CLOCK_SKEW_MS) return UNAUTHORIZED;

  const { data, error } = await supabase
    .from("admin_users")
    .select("id, email, role, password_hash, is_active, sessions_valid_after")
    .eq("id", parsed.adminId)
    .maybeSingle();
  if (error) {
    console.error("admin lookup failed:", error.message);
    return { status: 503, code: "SERVER_ERROR", error: "Could not check the admin account." };
  }

  const row = data as AdminRow | null;
  if (!row || !row.is_active) return UNAUTHORIZED;

  const expected = sign(secret, row.id, parsed.expiresAt, row.password_hash);
  if (!safeEqual(parsed.signature, expected)) return UNAUTHORIZED;

  // A logout (revokeAdminSessions) cancels every cookie issued up to that moment.
  if (issuedAtOf(parsed.expiresAt) <= validAfterMs(row.sessions_valid_after)) return UNAUTHORIZED;

  return { admin: { id: row.id, email: row.email, role: row.role } };
}

/**
 * Guard for every /api/admin route (except login). Returns the signed-in admin, or the error
 * response to send back. A valid signature alone is not enough: the account must still exist
 * and be active, its password must not have changed since the cookie was issued, and the cookie
 * must not have been revoked by a logout.
 *
 * Roles: a moderator can do the normal moderation work. A route that needs more passes
 * `role: "admin"`; a moderator then gets 403 FORBIDDEN_ROLE (an unknown role value is refused too).
 */
export async function requireAdmin(
  request: NextRequest,
  supabase: SupabaseClient,
  options: { mutating?: boolean; role?: "admin" } = {}
): Promise<{ admin: AdminUser } | { response: NextResponse }> {
  const secret = sessionSecret();
  if (!secret) return { response: deny(503, "NOT_CONFIGURED", "Admin access is not set up on this server.") };

  if (options.mutating && !isSameOrigin(request)) {
    return { response: deny(403, "FORBIDDEN_ORIGIN", "Request not allowed.") };
  }

  const result = await checkAdminCookie(request, supabase, secret);
  if (!("admin" in result)) return { response: deny(result.status, result.code, result.error) };

  // Checked only after the sign-in is proven, so a visitor without a session still gets 401.
  if (options.role === "admin" && result.admin.role !== "admin") {
    return { response: deny(403, "FORBIDDEN_ROLE", "Your account is not allowed to do this.") };
  }
  return result;
}

/**
 * Same checks as requireAdmin, but only answers "who is this cookie?": the admin, or null when there
 * is no valid cookie (also when admin access is not configured). No origin check: the logout route
 * does that itself. Throws only when the database cannot be read.
 */
export async function verifyAdminCookie(request: NextRequest, supabase: SupabaseClient): Promise<AdminUser | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const result = await checkAdminCookie(request, supabase, secret);
  if ("admin" in result) return result.admin;
  if (result.status === 503) throw new Error(result.error);
  return null;
}

/** Logout / "sign out everywhere": every cookie issued up to now stops working. Returns false if it could not be saved. */
export async function revokeAdminSessions(supabase: SupabaseClient, adminId: string): Promise<boolean> {
  const { error } = await supabase
    .from("admin_users")
    .update({ sessions_valid_after: new Date().toISOString() })
    .eq("id", adminId);
  if (error) console.error("admin session revoke failed:", error.message);
  return !error;
}

// ----------------------------------------------------------------------------- audit log

export type AuditAction =
  | "login"
  | "complaint_approved"
  | "complaint_rejected"
  | "complaint_marked_duplicate"
  | "sensitive_media_viewed"
  | "message_status_changed"
  | "helper_created"
  | "helper_verified"
  | "helper_deactivated";

/** One row in admin_audit_log. Returns false when the row could not be saved. */
export async function writeAudit(
  supabase: SupabaseClient,
  admin: AdminUser,
  action: AuditAction,
  target: { complaintId?: string; messageId?: string; details?: Record<string, unknown> } = {}
): Promise<boolean> {
  const { error } = await supabase.from("admin_audit_log").insert({
    admin_id: admin.id,
    admin_email: admin.email,
    action,
    complaint_id: target.complaintId ?? null,
    message_id: target.messageId ?? null,
    details: target.details ?? {},
  });
  if (error) console.error("audit log write failed:", action, error.message);
  return !error;
}
