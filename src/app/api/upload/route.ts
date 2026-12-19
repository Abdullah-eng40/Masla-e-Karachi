import { randomUUID } from "crypto";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, MEDIA_BUCKET } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticateOfficer, officerCanAccess, writeOfficerAudit, type Officer } from "@/lib/official-token";
import { MAX_MEDIA_BYTES, MediaError, processMedia } from "@/lib/image";
import {
  AFTER_PHOTO_PURPOSES,
  buildAfterPhotoPath,
  getPublicMediaUrl,
  isUuid,
  type AfterPhotoPurpose,
} from "@/lib/media-path";

export const runtime = "nodejs";

// The file limit is MAX_MEDIA_BYTES (4 MB, lib/image.ts). The request may be a little bigger
// because of the form fields; Vercel itself refuses bodies above about 4.5 MB.
const MAX_REQUEST_BYTES = MAX_MEDIA_BYTES + 256 * 1024;

// Statuses in which a citizen after-photo makes sense (same list as PATCH claimable states).
const CLAIMABLE_STATUSES = ["published", "in_progress", "reopened"];
// Statuses in which the department may attach proof.
const DEPARTMENT_STATUSES = ["published", "in_progress", "reopened", "citizen_fix_pending_verification"];

const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string, headers?: Record<string, string>) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: { ...NO_STORE, ...headers } });
}

/**
 * POST /api/upload - after-photo upload used by MarkAsFixedButton.tsx
 * (fields: file, complaintId, purpose="citizen_fix_after_photo") and by the Official
 * dashboard ("department_after_photo", needs the officer's own access token and only works
 * for complaints of that officer's authority). Photos only, at most 4 MB.
 * Pipeline: rate limit -> validate -> EXIF strip + compress (lib/image.ts) ->
 * store as <purpose>/<complaintId>-<random>.jpg -> return the path (+ url).
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const declaredSize = Number(request.headers.get("content-length") ?? 0);
    if (declaredSize > MAX_REQUEST_BYTES) {
      return fail(413, "FILE_TOO_LARGE", "File exceeds the 4MB limit.");
    }

    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));

    const ipLimit = await checkRateLimit(supabase, { key: `upload:${ipHash}`, limit: 20, windowMs: 60 * 60 * 1000 });
    if (!ipLimit.allowed) {
      return ipLimit.unavailable
        ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
        : fail(429, "RATE_LIMITED", "Too many uploads, please slow down.", { "Retry-After": "3600" });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      // Wrong content-type or a broken body is the caller's mistake, not a server error.
      return fail(400, "INVALID_REQUEST", "Invalid request.");
    }
    const file = formData.get("file");
    const rawComplaintId = String(formData.get("complaintId") ?? "");
    const purpose = String(formData.get("purpose") ?? "");

    if (!(file instanceof File) || file.size === 0) return fail(400, "INVALID_REQUEST", "No file provided.");
    if (file.size > MAX_REQUEST_BYTES) return fail(413, "FILE_TOO_LARGE", "File exceeds the 4MB limit.");
    if (!isUuid(rawComplaintId)) return fail(400, "INVALID_REQUEST", "complaintId is invalid.");
    if (!AFTER_PHOTO_PURPOSES.includes(purpose as AfterPhotoPurpose)) {
      return fail(400, "INVALID_REQUEST", "Invalid purpose.");
    }
    const typedPurpose = purpose as AfterPhotoPurpose;
    const complaintId = rawComplaintId.toLowerCase();

    // Department uploads need an officer's access token - checked before the complaint is read.
    let officer: Officer | null = null;
    if (typedPurpose === "department_after_photo") {
      const provided = request.headers.get("x-official-token") ?? formData.get("officialToken");
      officer = await authenticateOfficer(supabase, provided);
      if (!officer) return fail(401, "UNAUTHORIZED", "Unauthorized.");
    }

    const { data: complaint, error: complaintError } = await supabase
      .from("complaints")
      .select("id, status, is_sensitive, authority_id")
      .eq("id", complaintId)
      .maybeSingle();
    if (complaintError) throw complaintError;

    const allowedStatuses = typedPurpose === "citizen_fix_after_photo" ? CLAIMABLE_STATUSES : DEPARTMENT_STATUSES;
    // Unknown id and "not allowed to upload here" get the same answer.
    if (!complaint || !allowedStatuses.includes(complaint.status)) {
      return fail(404, "NOT_FOUND", "Complaint not found.");
    }
    // An officer can only upload proof for their own authority's complaints (same answer as "missing").
    if (officer && !officerCanAccess(officer, (complaint.authority_id as string | null) ?? null)) {
      return fail(404, "NOT_FOUND", "Complaint not found.");
    }
    // Sensitive complaints never get a publicly stored citizen photo.
    if (complaint.is_sensitive && typedPurpose === "citizen_fix_after_photo") {
      return fail(403, "CITIZEN_FIX_NOT_ALLOWED", "This complaint can't be marked as fixed by citizens.");
    }
    // ...and the department's proof would land in the same PUBLIC bucket, so it is refused too
    // (the officer has already passed the authority check above, so this reveals nothing new to them).
    if (complaint.is_sensitive && typedPurpose === "department_after_photo") {
      return fail(403, "SENSITIVE_NO_PUBLIC_PHOTO", "A public photo can't be added to this complaint.");
    }

    // Per complaint AND per connection, so one troublemaker cannot use up the allowance of everybody else.
    const complaintLimit = await checkRateLimit(supabase, {
      key: `upload-complaint:${complaintId}:${ipHash}`,
      limit: 6,
      windowMs: 24 * 60 * 60 * 1000,
    });
    if (!complaintLimit.allowed) {
      return complaintLimit.unavailable
        ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
        : fail(429, "RATE_LIMITED", "Too many uploads for this complaint today.", { "Retry-After": "86400" });
    }

    let processed;
    try {
      processed = await processMedia(file);
    } catch (err) {
      // Only our own short, user-safe messages (MediaError) are shown. Any other error is logged briefly and
      // answered generically, so no library or system text reaches the visitor.
      if (err instanceof MediaError) return fail(400, "INVALID_FILE", err.message);
      console.error("processMedia failed unexpectedly:", err instanceof Error ? err.name : "unknown");
      return fail(400, "INVALID_FILE", "This file can't be used. Please upload a JPG or PNG photo.");
    }
    if (processed.isVideo) {
      return fail(400, "INVALID_FILE", "Please upload a photo (JPG or PNG) as proof.");
    }

    const storagePath = buildAfterPhotoPath(typedPurpose, complaintId, randomUUID());
    const { error: uploadError } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, processed.buffer, { contentType: processed.contentType, upsert: false });
    if (uploadError) throw uploadError;

    if (officer) {
      await writeOfficerAudit(supabase, officer, "officer_after_photo_uploaded", {
        complaintId,
        details: { path: storagePath },
      });
    }

    return NextResponse.json(
      { ok: true, path: storagePath, url: getPublicMediaUrl(supabase, storagePath) },
      { status: 201, headers: NO_STORE }
    );
  } catch (err) {
    console.error("POST /api/upload failed:", err);
    return fail(500, "SERVER_ERROR", "Upload failed. Please try again.");
  }
}
