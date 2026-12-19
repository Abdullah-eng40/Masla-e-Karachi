import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-auth";
import { SERVICE_UNAVAILABLE_BODY, isSupabaseNotConfigured } from "@/lib/supabase/errors";

export const runtime = "nodejs";

/** The answer names the signed-in admin: browsers and proxies must never keep a copy. */
const NO_STORE = { "Cache-Control": "no-store" } as const;

/** GET /api/admin/session - who is signed in (the admin screen uses this to choose login form or panel). */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, getSupabaseAdmin());
    if ("response" in auth) return auth.response;
    return NextResponse.json({ ok: true, admin: { email: auth.admin.email, role: auth.admin.role } }, { headers: NO_STORE });
  } catch (err) {
    if (isSupabaseNotConfigured(err)) {
      return NextResponse.json(SERVICE_UNAVAILABLE_BODY, { status: 503, headers: NO_STORE });
    }
    console.error("GET /api/admin/session failed:", err);
    return NextResponse.json({ ok: false, error: "Could not check the session.", code: "SERVER_ERROR" }, { status: 500, headers: NO_STORE });
  }
}
