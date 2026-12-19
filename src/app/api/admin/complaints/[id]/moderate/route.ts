import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, writeAudit, type AuditAction } from "@/lib/admin-auth";
import { isUuid } from "@/lib/media-path";

export const runtime = "nodejs";

const NOTE_MAX = 300;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * POST /api/admin/complaints/[id]/moderate.
 * Body: { action: "approve" | "reject" | "duplicate", note?: string, duplicateOf?: uuid }
 * Only a complaint that is still "pending_review" can be moderated (compare-and-set, so two
 * moderators cannot decide the same complaint twice). There is no way back from "rejected" here.
 * A duplicate must point at an existing complaint that was not rejected itself (no dead ends, no loops).
 *  - approve:   status -> published, published_at = now (the overdue clock starts here)
 *  - reject:    status -> rejected; a reason is required and is shown to the reporter on the Track page
 *  - duplicate: status -> rejected + is_duplicate_of = the existing complaint
 * Every decision adds a status_updates row and an audit log row.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase, { mutating: true });
    if ("response" in auth) return auth.response;

    const { id } = await params;
    if (!isUuid(id)) return fail(400, "INVALID_ID", "Invalid complaint id.");

    const body = (await request.json().catch(() => null)) as { action?: unknown; note?: unknown; duplicateOf?: unknown } | null;
    const action = body?.action;
    if (action !== "approve" && action !== "reject" && action !== "duplicate") {
      return fail(400, "INVALID_ACTION", "Unknown action.");
    }
    const note = typeof body?.note === "string" ? body.note.trim() : "";
    if (note.length > NOTE_MAX) return fail(400, "NOTE_TOO_LONG", `The reason can be at most ${NOTE_MAX} characters.`);
    if (action === "reject" && !note) return fail(400, "REASON_REQUIRED", "Please write the reason for rejecting.");

    let duplicateOf: string | null = null;
    if (action === "duplicate") {
      const target = body?.duplicateOf;
      if (!isUuid(target) || target.toLowerCase() === id.toLowerCase()) {
        return fail(400, "INVALID_DUPLICATE", "Give the id of a different, existing complaint.");
      }
      const { data: original, error: originalError } = await supabase.from("complaints").select("id, status").eq("id", target).maybeSingle();
      if (originalError) throw originalError;
      if (!original) return fail(400, "INVALID_DUPLICATE", "Give the id of a different, existing complaint.");
      // A rejected complaint is never public and may itself be a merged duplicate: pointing at it would lose the report.
      if ((original as { status?: unknown }).status === "rejected") {
        return fail(400, "INVALID_DUPLICATE", "That complaint was rejected. Point to the one that was kept.");
      }
      duplicateOf = target;
    }

    const now = new Date().toISOString();
    const changes =
      action === "approve"
        ? { status: "published", published_at: now, updated_at: now }
        : action === "reject"
          ? { status: "rejected", updated_at: now }
          : { status: "rejected", is_duplicate_of: duplicateOf, updated_at: now };

    const { data: changed, error: updateError } = await supabase
      .from("complaints")
      .update(changes)
      .eq("id", id)
      .eq("status", "pending_review")
      .select("id");
    if (updateError) throw updateError;
    if (!changed || changed.length === 0) {
      const { data: exists } = await supabase.from("complaints").select("id").eq("id", id).maybeSingle();
      return exists
        ? fail(409, "NOT_PENDING", "This complaint was already decided.")
        : fail(404, "NOT_FOUND", "Complaint not found.");
    }

    // A merged duplicate cannot keep helpers working on it: their active claims are withdrawn.
    // The complaint is already decided, so a failure here is only logged.
    if (action === "duplicate") {
      const { error: claimError } = await supabase
        .from("helper_claims")
        .update({ status: "withdrawn", closed_at: now })
        .eq("complaint_id", id)
        .eq("status", "active");
      if (claimError) console.error("helper claims withdraw failed after duplicate:", id, claimError.message);
    }

    const timelineNote =
      action === "approve"
        ? "Approved by a moderator. The report is now public."
        : action === "reject"
          ? note
          : "Rejected as a duplicate of an existing report.";
    const { error: timelineError } = await supabase.from("status_updates").insert({
      complaint_id: id,
      status: action === "approve" ? "published" : "rejected",
      note: timelineNote,
    });
    if (timelineError) console.error("status_updates insert failed after moderation:", id, timelineError.message);

    const auditAction: AuditAction =
      action === "approve" ? "complaint_approved" : action === "reject" ? "complaint_rejected" : "complaint_marked_duplicate";
    const auditLogged = await writeAudit(supabase, auth.admin, auditAction, {
      complaintId: id,
      details: { ...(note ? { note } : {}), ...(duplicateOf ? { duplicateOf } : {}) },
    });

    return NextResponse.json(
      {
        ok: true,
        status: action === "approve" ? "published" : "rejected",
        auditLogged,
        timelineSaved: !timelineError,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("POST /api/admin/complaints/[id]/moderate failed:", err);
    return fail(500, "SERVER_ERROR", "Could not save the decision.");
  }
}
