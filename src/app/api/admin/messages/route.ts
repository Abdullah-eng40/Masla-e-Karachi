import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

const MESSAGE_STATUSES = ["new", "in_review", "closed"] as const;
const MAX_ROWS = 100;

/**
 * GET /api/admin/messages?status=new: contact messages, "this complaint is wrong" reports
 * and takedown requests (written by POST /api/contact). Admin only; newest first.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase);
    if ("response" in auth) return auth.response;

    const status = request.nextUrl.searchParams.get("status") ?? "new";
    if (!(MESSAGE_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json({ ok: false, error: "Unknown status.", code: "INVALID_STATUS" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("contact_messages")
      .select("id, kind, message, complaint_ref, complaint_id, reply_contact, status, created_at")
      .eq("status", status)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS);
    if (error) throw error;

    const messages = (data ?? []).map((row) => ({
      id: row.id,
      kind: row.kind,
      message: row.message,
      complaintRef: row.complaint_ref ?? null,
      complaintId: row.complaint_id ?? null,
      replyContact: row.reply_contact ?? null,
      status: row.status,
      createdAt: row.created_at,
    }));
    return NextResponse.json({ ok: true, messages });
  } catch (err) {
    console.error("GET /api/admin/messages failed:", err);
    return NextResponse.json({ ok: false, error: "Could not load messages.", code: "SERVER_ERROR" }, { status: 500 });
  }
}
