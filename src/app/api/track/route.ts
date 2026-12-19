import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp, hashTrackingCode, isValidTrackingCode } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

interface TrackRequestBody {
  code?: string;
}

const NO_STORE = { "Cache-Control": "no-store" };
// Every JSON body of this API is tiny (the longest text is 1000 characters); anything bigger is abuse.
const MAX_BODY_BYTES = 4 * 1024;

type JsonBody = { ok: true; value: unknown } | { ok: false; tooLarge: boolean };

/** Reads a JSON body with a size limit that also works without a content-length header. Never throws. */
async function readJsonBody(request: NextRequest, maxBytes: number = MAX_BODY_BYTES): Promise<JsonBody> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, tooLarge: true };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, tooLarge: false };
  }
  if (Buffer.byteLength(text) > maxBytes) return { ok: false, tooLarge: true };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, tooLarge: false };
  }
}

// Same error shape as every other route: { ok: false, error, code }.
function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * POST /api/track - "Track Complaint" page: look
 * up a complaint by tracking code, no login needed. Only the HASH of the
 * code is ever stored (step 5e), so we hash the incoming code and compare
 * hashes - the plain code never touches the database.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const supabase = getSupabaseAdmin();
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);

    // Codes have 32^6 (about 1.07 billion) combinations, but still worth slowing
    // down brute-force guessing from a single IP.
    const rateLimit = await checkRateLimit(supabase, {
      key: `track:${ipHash}`,
      limit: 20,
      windowMs: 60 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return rateLimit.unavailable
        ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
        : fail(429, "RATE_LIMITED", "Too many attempts, please try again later.");
    }

    const read = await readJsonBody(request);
    if (!read.ok && read.tooLarge) return fail(413, "PAYLOAD_TOO_LARGE", "Request is too large.");
    const body = (read.ok && read.value && typeof read.value === "object" ? read.value : null) as TrackRequestBody | null;
    // A non-string "code" (number, object ...) is a bad request, never a server error.
    const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : undefined;

    if (!code || !isValidTrackingCode(code)) {
      return fail(400, "INVALID_CODE", "Invalid tracking code format.");
    }

    const codeHash = hashTrackingCode(code);

    const { data: complaint, error } = await supabase
      .from("complaints")
      .select(
        `id, category, status, resolved_by, area_name, town_name, photo_url, after_photo_url,
         is_sensitive, created_at, updated_at,
         authority:authorities(name_en, name_ur, short_name)`
      )
      .eq("tracking_code_hash", codeHash)
      .maybeSingle();
    if (error) throw error;

    if (!complaint) {
      return fail(404, "NOT_FOUND", "No complaint found for that code.");
    }

    const { data: timelineRows, error: timelineError } = await supabase
      .from("status_updates")
      .select("status, note, created_at")
      .eq("complaint_id", complaint.id)
      .order("created_at", { ascending: true });
    if (timelineError) throw timelineError;

    const isSensitive = Boolean(complaint.is_sensitive);

    // Private to whoever holds the code: never cached by a browser or a shared cache.
    return NextResponse.json(
      {
        ok: true,
        complaint: {
          id: complaint.id,
          category: complaint.category,
          status: complaint.status,
          resolvedBy: complaint.resolved_by,
          areaName: isSensitive ? "Location withheld" : complaint.area_name,
          townName: complaint.town_name,
          photoUrl: isSensitive ? null : complaint.photo_url,
          afterPhotoUrl: isSensitive ? null : complaint.after_photo_url,
          authority: complaint.authority,
          createdAt: complaint.created_at,
          updatedAt: complaint.updated_at,
          timeline: timelineRows ?? [],
        },
        },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error("POST /api/track failed:", err);
    return fail(500, "SERVER_ERROR", "Something went wrong.");
  }
}
