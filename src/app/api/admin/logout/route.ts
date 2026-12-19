import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { ADMIN_COOKIE, isSameOrigin, revokeAdminSessions, verifyAdminCookie } from "@/lib/admin-auth";

export const runtime = "nodejs";

/**
 * POST /api/admin/logout - ends the session for real: every cookie issued up to now is cancelled on the
 * server (sessions_valid_after), then the cookie is cleared in this browser. A missing or invalid cookie
 * still answers 200. If the server cannot save the cancel, it answers 503 and keeps the cookie so the
 * admin can try again.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Request not allowed.", code: "FORBIDDEN_ORIGIN" }, { status: 403 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const admin = await verifyAdminCookie(request, supabase);
    if (admin && !(await revokeAdminSessions(supabase, admin.id))) {
      return NextResponse.json({ ok: false, error: "Could not sign out. Please try again.", code: "SERVER_ERROR" }, { status: 503 });
    }
  } catch (err) {
    console.error("POST /api/admin/logout failed:", err);
    return NextResponse.json({ ok: false, error: "Could not sign out. Please try again.", code: "SERVER_ERROR" }, { status: 503 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
