import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare";

/**
 * Officer access (first stage of a real officer login).
 * - Every authority has its own access token(s) in officer_credentials. Only the SHA-256 hash
 *   of a token is stored. Tokens are long random strings, so a plain hash is enough.
 * - An officer can only see and update complaints of the authority their token belongs to.
 * - Every officer action is written to admin_audit_log (actor_type = "officer").
 * - The old shared OFFICIAL_ACCESS_TOKEN works outside production only (local testing).
 *
 * A token may carry an optional expiry (officer_credentials.expires_at, migration 0015). null/missing = never expires.
 * Not built yet: personal officer accounts with passwords.
 */

export interface Officer {
  /** officer_credentials.id, or null for the dev-only shared token. */
  id: string | null;
  label: string;
  /** The only authority this officer may touch. null = every authority (dev-only shared token). */
  authorityId: string | null;
}

const MAX_TOKEN_LENGTH = 200;

export function hashOfficerToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Legacy shared token. Constant-time compare against OFFICIAL_ACCESS_TOKEN.
 * Always false in production, and always false when the variable is empty.
 */
export function officialTokenMatches(provided: unknown): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const expected = process.env.OFFICIAL_ACCESS_TOKEN;
  if (!expected || typeof provided !== "string" || provided.length === 0) return false;
  return safeEqual(provided, expected);
}

/**
 * Finds the officer a token belongs to. Returns null for a missing, wrong, revoked or expired token (all look the same to the caller).
 * Throws if the database cannot be read (the caller answers 500, not 401).
 */
/** True when `expiresAt` has passed. null/undefined = no expiry. An unreadable value fails closed (counts as expired). */
export function isOfficerTokenExpired(expiresAt: unknown, now: Date = new Date()): boolean {
  if (expiresAt === null || expiresAt === undefined || expiresAt === "") return false;
  const time = new Date(expiresAt as string | number | Date).getTime();
  if (!Number.isFinite(time)) return true;
  return time <= now.getTime();
}

export async function authenticateOfficer(supabase: SupabaseClient, provided: unknown): Promise<Officer | null> {
  if (typeof provided !== "string" || provided.length === 0 || provided.length > MAX_TOKEN_LENGTH) return null;

  const { data, error } = await supabase
    .from("officer_credentials")
    .select("id, label, authority_id, is_active, expires_at")
    .eq("token_hash", hashOfficerToken(provided))
    .maybeSingle();
  if (error) throw error;

  const row = data as { id: string; label: string; authority_id: string; is_active: boolean; expires_at?: string | null } | null;
  // An expired token is treated exactly like a revoked one: no officer, no last_used_at update.
  if (row && row.is_active && !isOfficerTokenExpired(row.expires_at)) {
    // Best effort: a failed "last used" update must never block the officer.
    const { error: touchError } = await supabase
      .from("officer_credentials")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", row.id);
    if (touchError) console.error("officer last_used_at update failed:", touchError.message);
    return { id: row.id, label: row.label, authorityId: row.authority_id };
  }

  if (officialTokenMatches(provided)) return { id: null, label: "dev-shared-token", authorityId: null };
  return null;
}

/** True when this officer may act on a complaint of `complaintAuthorityId`. */
export function officerCanAccess(officer: Officer, complaintAuthorityId: string | null): boolean {
  if (officer.authorityId === null) return true; // dev-only shared token
  return complaintAuthorityId !== null && complaintAuthorityId === officer.authorityId;
}

export type OfficerAuditAction = "officer_status_changed" | "officer_after_photo_uploaded";

/** One row in admin_audit_log for an officer action. Returns false if it could not be saved. */
export async function writeOfficerAudit(
  supabase: SupabaseClient,
  officer: Officer,
  action: OfficerAuditAction,
  target: { complaintId: string; details?: Record<string, unknown> }
): Promise<boolean> {
  const { error } = await supabase.from("admin_audit_log").insert({
    admin_id: null,
    admin_email: `officer:${officer.label}`,
    actor_type: "officer",
    officer_id: officer.id,
    authority_id: officer.authorityId,
    action,
    complaint_id: target.complaintId,
    details: target.details ?? {},
  });
  if (error) console.error("officer audit write failed:", action, error.message);
  return !error;
}
