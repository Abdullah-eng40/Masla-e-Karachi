import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin, writeAudit } from "@/lib/admin-auth";
import { isUuid } from "@/lib/media-path";

export const runtime = "nodejs";

const STATUSES = ["new", "in_review", "closed"];

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * PATCH /api/admin/messages/[id] { status }: move a message between new / in_review / closed.
 * The update only applies while the message still has the status that was read (compare-and-set), so two
 * moderators cannot overwrite each other and the audit row's "from" is always true.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase, { mutating: true });
    if ("response" in auth) return auth.response;

    const { id } = await params;
    if (!isUuid(id)) return fail(400, "INVALID_ID", "Invalid message id.");

    const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
    const status = body?.status;
    if (typeof status !== "string" || !STATUSES.includes(status)) return fail(400, "INVALID_STATUS", "Unknown status.");

    const { data: before, error: readError } = await supabase.from("contact_messages").select("id, status").eq("id", id).maybeSingle();
    if (readError) throw readError;
    if (!before) return fail(404, "NOT_FOUND", "Message not found.");

    const { data: changed, error: updateError } = await supabase
      .from("contact_messages")
      .update({ status })
      .eq("id", id)
      .eq("status", before.status)
      .select("id");
    if (updateError) throw updateError;
    if (!changed || changed.length === 0) {
      return fail(409, "CONFLICT", "This message was changed by someone else. Reload and try again.");
    }

    const auditLogged = await writeAudit(supabase, auth.admin, "message_status_changed", {
      messageId: id,
      details: { from: before.status, to: status },
    });
    return NextResponse.json({ ok: true, status, auditLogged }, { headers: NO_STORE });
  } catch (err) {
    console.error("PATCH /api/admin/messages/[id] failed:", err);
    return fail(500, "SERVER_ERROR", "Could not update the message.");
  }
}
