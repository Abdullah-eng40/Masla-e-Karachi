import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

const MAX_ROWS = 100;

/** GET /api/admin/audit: the latest admin actions, newest first. Admin only. */
export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase, { role: "admin" });
    if ("response" in auth) return auth.response;

    const { data, error } = await supabase
      .from("admin_audit_log")
      .select("id, admin_email, action, complaint_id, message_id, details, created_at")
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS);
    if (error) throw error;

    const entries = (data ?? []).map((row) => ({
      id: row.id,
      adminEmail: row.admin_email,
      action: row.action,
      complaintId: row.complaint_id ?? null,
      messageId: row.message_id ?? null,
      details: row.details ?? {},
      createdAt: row.created_at,
    }));
    return NextResponse.json({ ok: true, entries });
  } catch (err) {
    console.error("GET /api/admin/audit failed:", err);
    return NextResponse.json({ ok: false, error: "Could not load the audit log.", code: "SERVER_ERROR" }, { status: 500 });
  }
}
