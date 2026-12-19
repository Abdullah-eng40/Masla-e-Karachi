import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticateHelper, helperTypeAllowed } from "@/lib/helper-token";
import { claimExpiryDate, helperMaxActiveClaims } from "@/lib/helper-claims";
import { isUuid } from "@/lib/media-path";

export const runtime = "nodejs";

// A complaint the public can see at all. Anything else (pending_review, rejected) looks "not found".
const PUBLIC_STATUSES = [
  "published",
  "in_progress",
  "citizen_fix_pending_verification",
  "resolved_department",
  "resolved_community",
  "reopened",
];

// Statuses a helper may claim. A complaint that is already waiting for a vote or is resolved cannot be claimed.
const CLAIMABLE_STATUSES = ["published", "in_progress", "reopened"];

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * POST /api/helper/claims  { complaintId }  +  header x-helper-token
 * "I will work on this complaint." Creates a claim record only: the complaint status does NOT change.
 *
 * Order (do not change): rate limit (BEFORE the token is looked at, so guessing tokens is slow)
 *   -> token (401) -> complaint (404 not found / not public, 403 sensitive)
 *   -> status must be published / in_progress / reopened (409)
 *   -> the helper must have fewer than HELPER_MAX_ACTIVE_CLAIMS active claims (429)
 *   -> insert (the unique index allows only ONE active claim per complaint: 409).
 * A database problem is always a 500 (or 503 from the rate limiter), never a 401.
 * Answer: { ok: true, expiresAt }.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));

    const limit = await checkRateLimit(supabase, { key: `helper-claim:${ipHash}`, limit: 60, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "RATE_LIMITED", "Too many attempts. Try again later.");

    const helper = await authenticateHelper(supabase, request.headers.get("x-helper-token"));
    if (!helper) return fail(401, "UNAUTHORIZED", "Unauthorized.");
    // Non-political site: a "party" helper (or any unknown type) is refused unless HELPER_ALLOW_PARTY=true.
    // Looks exactly like a bad token.
    if (!helperTypeAllowed(helper.helperType)) return fail(401, "UNAUTHORIZED", "Unauthorized.");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail(400, "BAD_REQUEST", "Invalid request.");
    }
    const rawId = (body as { complaintId?: unknown } | null)?.complaintId;
    if (!isUuid(rawId)) return fail(400, "BAD_REQUEST", "Invalid complaint id.");
    const complaintId = rawId.toLowerCase();

    const { data, error } = await supabase
      .from("complaints")
      .select("id, status, is_sensitive, is_duplicate_of")
      .eq("id", complaintId)
      .maybeSingle();
    if (error) throw error;

    const complaint = data as { id: string; status: string; is_sensitive: boolean; is_duplicate_of: string | null } | null;
    // Same 404 for "does not exist" and "not public yet" - nothing to learn from it.
    if (!complaint || !PUBLIC_STATUSES.includes(complaint.status)) return fail(404, "NOT_FOUND", "Complaint not found.");
    // Privacy promise: no claim, no credit, no scoreboard count on a sensitive complaint.
    if (complaint.is_sensitive) return fail(403, "SENSITIVE", "This complaint cannot be claimed.");
    if (complaint.is_duplicate_of) return fail(409, "DUPLICATE", "This complaint was merged into another one.");
    if (!CLAIMABLE_STATUSES.includes(complaint.status)) {
      return fail(409, "NOT_CLAIMABLE", "This complaint cannot be claimed right now.");
    }

    const now = new Date();
    const nowIso = now.toISOString();

    // A claim whose time is up but that the daily job has not closed yet must not block a new one.
    const { error: expireError } = await supabase
      .from("helper_claims")
      .update({ status: "expired", closed_at: nowIso })
      .eq("complaint_id", complaintId)
      .eq("status", "active")
      .lt("expires_at", nowIso);
    if (expireError) throw expireError;

    const { count, error: countError } = await supabase
      .from("helper_claims")
      .select("id", { count: "exact", head: true })
      .eq("helper_id", helper.id)
      .eq("status", "active")
      .gte("expires_at", nowIso);
    if (countError) throw countError;
    if ((count ?? 0) >= helperMaxActiveClaims()) {
      return fail(429, "TOO_MANY_CLAIMS", "You already have the maximum number of active claims.");
    }

    const expiresAt = claimExpiryDate(now).toISOString();
    const { error: insertError } = await supabase.from("helper_claims").insert({
      complaint_id: complaintId,
      helper_id: helper.id,
      status: "active",
      claimed_at: nowIso,
      expires_at: expiresAt,
    });
    if (insertError) {
      // 23505 = unique violation: someone else (or this helper) already has an active claim on it.
      if ((insertError as { code?: string }).code === "23505") {
        return fail(409, "ALREADY_CLAIMED", "Someone is already working on this complaint.");
      }
      throw insertError;
    }

    // The count above and this insert are two steps, so two parallel requests could both pass the
    // limit. Count again now; if this claim pushed the helper over, take it back (fail safe).
    const { count: afterCount, error: afterCountError } = await supabase
      .from("helper_claims")
      .select("id", { count: "exact", head: true })
      .eq("helper_id", helper.id)
      .eq("status", "active")
      .gte("expires_at", nowIso);
    if (afterCountError) throw afterCountError;
    if ((afterCount ?? 0) > helperMaxActiveClaims()) {
      const { error: undoError } = await supabase
        .from("helper_claims")
        .update({ status: "withdrawn", closed_at: new Date().toISOString() })
        .eq("complaint_id", complaintId)
        .eq("helper_id", helper.id)
        .eq("status", "active")
        .eq("claimed_at", nowIso);
      if (undoError) throw undoError;
      return fail(429, "TOO_MANY_CLAIMS", "You already have the maximum number of active claims.");
    }

    return NextResponse.json({ ok: true, expiresAt }, { headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/helper/claims failed:", err);
    return fail(500, "SERVER_ERROR", "Could not save the claim.");
  }
}
