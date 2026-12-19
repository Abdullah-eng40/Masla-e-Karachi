import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Helper access (solver credit). Same idea as officer access (src/lib/official-token.ts).
 * - A helper is a verified person / NGO (or a party, only if HELPER_ALLOW_PARTY=true) who may claim a
 *   complaint and say "I fixed it".
 * - Every helper has their own access token(s) in helper_credentials. Only the SHA-256 hash of a
 *   token is stored. Tokens are long random strings, so a plain hash is enough.
 * - A token only works while the credential is active AND the profile is verified AND active.
 * - The token is never logged and never put in an error message.
 *
 * Needs migration 0012_helpers.sql.
 */

export const HELPER_TYPES = ["individual", "ngo", "party"] as const;
export type HelperType = (typeof HELPER_TYPES)[number];

export interface Helper {
  /** helper_credentials.id (which token was used). */
  credentialId: string;
  /** helper_profiles.id */
  id: string;
  slug: string;
  nameEn: string;
  nameUr: string;
  helperType: HelperType;
}

const MAX_TOKEN_LENGTH = 200;

export function hashHelperToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * May a helper of this type be created / used? "individual" and "ngo" always.
 * "party" only when HELPER_ALLOW_PARTY=true (default: false, the website is non-political).
 * Any other value is never allowed.
 */
export function helperTypeAllowed(type: unknown): boolean {
  if (type === "individual" || type === "ngo") return true;
  if (type === "party") return process.env.HELPER_ALLOW_PARTY === "true";
  return false;
}

/**
 * Finds the helper a token belongs to. Returns null for a missing, wrong, too long or revoked token,
 * and for a profile that is not verified or not active.
 * Throws if the database cannot be read (the caller answers 500, not 401).
 */
export async function authenticateHelper(supabase: SupabaseClient, provided: unknown): Promise<Helper | null> {
  if (typeof provided !== "string" || provided.length === 0 || provided.length > MAX_TOKEN_LENGTH) return null;

  const { data: credential, error: credentialError } = await supabase
    .from("helper_credentials")
    .select("id, helper_id, is_active")
    .eq("token_hash", hashHelperToken(provided))
    .maybeSingle();
  if (credentialError) throw credentialError;

  const cred = credential as { id: string; helper_id: string; is_active: boolean } | null;
  if (!cred || !cred.is_active) return null;

  const { data: profile, error: profileError } = await supabase
    .from("helper_profiles")
    .select("id, slug, name_en, name_ur, helper_type, is_verified, is_active")
    .eq("id", cred.helper_id)
    .maybeSingle();
  if (profileError) throw profileError;

  const row = profile as {
    id: string;
    slug: string;
    name_en: string;
    name_ur: string;
    helper_type: HelperType;
    is_verified: boolean;
    is_active: boolean;
  } | null;
  if (!row || !row.is_verified || !row.is_active) return null;

  // Best effort: a failed "last used" update must never block the helper.
  const { error: touchError } = await supabase
    .from("helper_credentials")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", cred.id);
  if (touchError) console.error("helper last_used_at update failed:", touchError.message);

  return {
    credentialId: cred.id,
    id: row.id,
    slug: row.slug,
    nameEn: row.name_en,
    nameUr: row.name_ur,
    helperType: row.helper_type,
  };
}
