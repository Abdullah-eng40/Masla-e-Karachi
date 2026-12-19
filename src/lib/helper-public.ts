import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActiveClaim, HelperSummary, HelperType } from "@/components/complaint/types";

/**
 * The PUBLIC view of helpers, shared by the complaint API (GET /api/complaints/[id]) and the pages
 * (src/app/_lib/data.ts). One place decides what may be shown, so the two can never drift apart.
 *
 * Only the verified name, the type and the slug are ever returned. Never an id, token, hash, phone or e-mail:
 * every field is copied by name, so extra columns of a row can not leak.
 *
 * Needs migration 0012_helpers.sql.
 */

/** A helper with fewer than this many settled fixes (completed + rejected) is shown as "new" (decision F8). */
export const NEW_HELPER_SETTLED_CLAIMS = 3;

const OPEN_STATUSES = ["published", "in_progress", "reopened"];
const CLAIM_VISIBLE_STATUSES = [...OPEN_STATUSES, "citizen_fix_pending_verification"];

interface ProfileRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string;
  helper_type: HelperType;
  is_verified: boolean;
  is_active: boolean;
}

/**
 * Public summaries of verified helpers, keyed by helper id. Unknown and unverified helpers are left out.
 * `activeOnly`: also leave out helpers who were switched off (used for the "working on it" banner; a switched-off
 * helper keeps the credit they already earned, so the credit lookup does not use it).
 * Throws if the database cannot be read.
 */
export async function loadHelperSummaries(
  supabase: SupabaseClient,
  ids: string[],
  opts: { activeOnly?: boolean } = {}
): Promise<Map<string, HelperSummary>> {
  const unique = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))];
  const result = new Map<string, HelperSummary>();
  if (unique.length === 0) return result;

  const { data, error } = await supabase
    .from("helper_profiles")
    .select("id, slug, name_en, name_ur, helper_type, is_verified, is_active")
    .in("id", unique);
  if (error) throw error;

  const profiles = ((data ?? []) as ProfileRow[]).filter((p) => p.is_verified && (!opts.activeOnly || p.is_active));
  if (profiles.length === 0) return result;

  const { data: settled, error: settledError } = await supabase
    .from("helper_claims")
    .select("helper_id, status")
    .in(
      "helper_id",
      profiles.map((p) => p.id)
    )
    .in("status", ["completed", "rejected"]);
  if (settledError) throw settledError;
  const settledCount = new Map<string, number>();
  for (const row of (settled ?? []) as { helper_id: string }[]) {
    settledCount.set(row.helper_id, (settledCount.get(row.helper_id) ?? 0) + 1);
  }

  for (const p of profiles) {
    result.set(p.id, {
      slug: p.slug,
      nameEn: p.name_en,
      nameUr: p.name_ur,
      helperType: p.helper_type,
      isNew: (settledCount.get(p.id) ?? 0) < NEW_HELPER_SETTLED_CLAIMS,
    });
  }
  return result;
}

export interface ComplaintHelperInfo {
  /** The credit. ONLY on a resolved_community complaint. */
  solvedBy: HelperSummary | null;
  /** "Working on it" (or "claimed by" while the community votes). Only while the claim is running. */
  activeClaim: ActiveClaim | null;
}

const NO_HELPER_INFO: ComplaintHelperInfo = { solvedBy: null, activeClaim: null };

/**
 * solvedBy + activeClaim of one complaint. A sensitive complaint always gets null/null.
 * Never throws: a problem here is logged and the complaint page simply shows no helper
 * (it must not break the page, for example before migration 0012 has been run).
 */
export async function loadComplaintHelperInfo(
  supabase: SupabaseClient,
  complaint: { id: string; status: string; is_sensitive?: boolean | null; solved_by_helper_id?: string | null }
): Promise<ComplaintHelperInfo> {
  if (complaint.is_sensitive) return NO_HELPER_INFO;
  try {
    let activeClaimRow: { helper_id: string; expires_at: string } | null = null;
    if (CLAIM_VISIBLE_STATUSES.includes(complaint.status)) {
      const { data, error } = await supabase
        .from("helper_claims")
        .select("helper_id, expires_at")
        .eq("complaint_id", complaint.id)
        .eq("status", "active")
        .gte("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      activeClaimRow = data as { helper_id: string; expires_at: string } | null;
    }

    const wantsCredit = complaint.status === "resolved_community" && !!complaint.solved_by_helper_id;
    // Credit: a switched-off helper keeps it. Banner: only active helpers.
    const credit = wantsCredit
      ? (await loadHelperSummaries(supabase, [complaint.solved_by_helper_id as string])).get(complaint.solved_by_helper_id as string) ?? null
      : null;

    let activeClaim: ActiveClaim | null = null;
    if (activeClaimRow) {
      const helper = (await loadHelperSummaries(supabase, [activeClaimRow.helper_id], { activeOnly: true })).get(activeClaimRow.helper_id);
      if (helper) activeClaim = { helper, expiresAt: activeClaimRow.expires_at };
    }
    return { solvedBy: credit, activeClaim };
  } catch (err) {
    console.error("helper info for complaint failed:", err instanceof Error ? err.message : err);
    return NO_HELPER_INFO;
  }
}
