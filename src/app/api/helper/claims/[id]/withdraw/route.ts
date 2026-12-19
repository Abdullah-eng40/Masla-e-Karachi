import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticateHelper } from "@/lib/helper-token";
import { isUuid } from "@/lib/media-path";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * POST /api/helper/claims/[id]/withdraw  +  header x-helper-token
 * The helper takes back their OWN active claim (status -> withdrawn). It is not counted as solved or rejected.
 * Somebody else's claim looks exactly like a claim that does not exist (404).
 * Same order as claiming: rate limit first, then the token, then the claim.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const { id: rawId } = await context.params;
    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));

    const limit = await checkRateLimit(supabase, { key: `helper-withdraw:${ipHash}`, limit: 60, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "RATE_LIMITED", "Too many attempts. Try again later.");

    const helper = await authenticateHelper(supabase, request.headers.get("x-helper-token"));
    if (!helper) return fail(401, "UNAUTHORIZED", "Unauthorized.");

    if (!isUuid(rawId)) return fail(404, "NOT_FOUND", "Claim not found.");
    const claimId = rawId.toLowerCase();

    const { data, error } = await supabase
      .from("helper_claims")
      .select("id, helper_id, status")
      .eq("id", claimId)
      .maybeSingle();
    if (error) throw error;

    const claim = data as { id: string; helper_id: string; status: string } | null;
    if (!claim || claim.helper_id !== helper.id) return fail(404, "NOT_FOUND", "Claim not found.");
    if (claim.status !== "active") return fail(409, "NOT_ACTIVE", "This claim is not active.");

    // Compare-and-set: only an ACTIVE claim of this helper changes. If it changed in between, nothing is updated.
    const { data: updated, error: updateError } = await supabase
      .from("helper_claims")
      .update({ status: "withdrawn", closed_at: new Date().toISOString() })
      .eq("id", claimId)
      .eq("helper_id", helper.id)
      .eq("status", "active")
      .select("id");
    if (updateError) throw updateError;
    if (!updated || updated.length === 0) return fail(409, "NOT_ACTIVE", "This claim is not active.");

    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/helper/claims/[id]/withdraw failed:", err);
    return fail(500, "SERVER_ERROR", "Could not withdraw the claim.");
  }
}
