import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, PRIVATE_MEDIA_BUCKET } from "@/lib/supabase/server";
import { requireAdmin, writeAudit } from "@/lib/admin-auth";
import { isUuid } from "@/lib/media-path";

export const runtime = "nodejs";

const SIGNED_URL_SECONDS = 60;
const PRIVATE_PREFIX = "private:";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/** A storage path the server could have written: relative, no "..", no backslash or control characters. */
function isSafeStoragePath(path: string): boolean {
  if (path.length === 0 || path.length > 500 || path.startsWith("/") || path.includes("\\")) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  return !path.split("/").some((part) => part === ".." || part === "." || part === "");
}

/**
 * GET /api/admin/complaints/[id]/media: a 60-second signed link to the photo/video of a
 * SENSITIVE complaint (private bucket). Admin only. The view is written to the audit log BEFORE
 * the link is created: if the log cannot be saved, no link is given.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase);
    if ("response" in auth) return auth.response;

    const { id } = await params;
    if (!isUuid(id)) return fail(400, "INVALID_ID", "Invalid complaint id.");

    const { data, error } = await supabase
      .from("complaints")
      .select("id, is_sensitive, photo_url, video_url")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail(404, "NOT_FOUND", "Complaint not found.");

    // Missing = photo (as before). Any other value than photo/video is a mistake, not a silent photo request.
    const kindParam = request.nextUrl.searchParams.get("kind");
    if (kindParam !== null && kindParam !== "photo" && kindParam !== "video") return fail(400, "INVALID_KIND", "Unknown file kind.");
    const kind = kindParam === "video" ? "video" : "photo";
    const stored = (kind === "video" ? data.video_url : data.photo_url) as string | null;
    if (!stored) return fail(404, "NO_MEDIA", "This complaint has no such file.");

    if (!data.is_sensitive) {
      if (stored.startsWith(PRIVATE_PREFIX)) return fail(404, "NO_MEDIA", "This complaint has no such file.");
      return NextResponse.json({ ok: true, url: stored, expiresInSeconds: null }, { headers: NO_STORE });
    }

    if (!stored.startsWith(PRIVATE_PREFIX)) return fail(404, "NO_MEDIA", "This complaint has no such file.");
    const path = stored.slice(PRIVATE_PREFIX.length);
    // Checked BEFORE the audit row and the link: a malformed stored value never reaches storage.
    if (!isSafeStoragePath(path)) {
      console.error("admin media: unsafe private path stored for complaint", id);
      return fail(404, "NO_MEDIA", "This complaint has no such file.");
    }

    const logged = await writeAudit(supabase, auth.admin, "sensitive_media_viewed", { complaintId: id, details: { kind } });
    if (!logged) return fail(503, "AUDIT_FAILED", "Could not write the audit log, so the file was not opened.");

    const { data: signed, error: signError } = await supabase.storage
      .from(PRIVATE_MEDIA_BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (signError || !signed?.signedUrl) {
      console.error("createSignedUrl failed:", signError?.message);
      return fail(502, "MEDIA_UNAVAILABLE", "Could not open the file.");
    }

    const response = NextResponse.json({ ok: true, url: signed.signedUrl, expiresInSeconds: SIGNED_URL_SECONDS });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (err) {
    console.error("GET /api/admin/complaints/[id]/media failed:", err);
    return fail(500, "SERVER_ERROR", "Could not open the file.");
  }
}
