import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin, MEDIA_BUCKET, PRIVATE_MEDIA_BUCKET } from "@/lib/supabase/server";
import { generateTrackingCode, getClientIp, hashIp, hashTrackingCode } from "@/lib/tracking-code";
import { checkRateLimit, peekRateLimit } from "@/lib/rate-limit";
import { MAX_MEDIA_BYTES, MediaError, processMedia } from "@/lib/image";
import { reverseGeocode } from "@/lib/geocode";
import { verifyTurnstile } from "@/lib/turnstile";
import { pickAuthorityId, type AuthorityRow, type RouteRow } from "@/lib/authority-routing";
import { KARACHI_BOUNDS } from "@/components/report/karachi";
import type { CategoryId } from "@/components/report/CategoryStep";

export const runtime = "nodejs"; // sharp (image processing) needs the Node runtime, not Edge

// Plain string literals (not imported from CategoryStep.tsx, a "use client"
// file) so this route never pulls client-component code into the server
// bundle. Must stay in sync with CategoryStep.tsx and the category check in
// supabase/migrations/0008_split_categories.sql.
const VALID_CATEGORIES = [
  "gutter_sewerage",
  "road_pothole",
  "garbage",
  "water_supply",
  "electricity",
  "gas",
  "street_light",
  "sensitive_activity",
] as const;

const SENSITIVE_CATEGORIES: string[] = ["sensitive_activity"];

const DETAILS_MIN_LENGTH = 10; // matches DetailsStep.tsx
const DETAILS_MAX_LENGTH = 500;
const MAX_COMPLAINTS_PER_IP_PER_DAY = 5;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// The photo limit is MAX_MEDIA_BYTES (4 MB, lib/image.ts). The request may be a little bigger
// because of the form fields (same rule as /api/upload). Checked from the content-length
// header BEFORE formData() is read, so a huge body is never buffered in memory.
const MAX_REQUEST_BYTES = MAX_MEDIA_BYTES + 256 * 1024;

// If no authority's `categories` array matches, fall back to this slug
// instead of leaving authority_id null when possible (a complaint without an
// authority never shows on a ranking or dashboard). KMC is the general
// municipal body, so it is the least-wrong default.
const FALLBACK_AUTHORITY_SLUG = "kmc";

// Machine-readable error codes. ReportForm.tsx maps them to translated en/ur messages.
type ApiErrorCode =
  | "INVALID_CATEGORY"
  | "INVALID_LOCATION"
  | "INVALID_DETAILS"
  | "INVALID_FILE"
  | "INVALID_REQUEST"
  | "CAPTCHA_FAILED"
  | "CAPTCHA_UNAVAILABLE"
  | "RATE_LIMITED"
  | "DUPLICATE_TRACKING_CODE"
  | "SERVER_ERROR";

// Every answer is private: the success answer holds the tracking code (the only key to the report).
const NO_STORE = { "Cache-Control": "no-store" } as const;

function errorResponse(status: number, code: ApiErrorCode, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

/**
 * Removes characters that have no place in a complaint text: control characters (a NUL byte makes the database
 * refuse the row, which used to end in a 500) and the Unicode "direction override / isolate" marks, which can
 * make text read differently from how it is stored (spoofing in the moderator screen). Normal Urdu / English
 * text, new lines, tabs and the joiner / direction marks Urdu uses (ZWNJ, ZWJ, LRM, RLM) are kept.
 */
function cleanText(value: string): string {
  let out = "";
  for (const ch of value) {
    const c = ch.codePointAt(0) ?? 0;
    const control = (c <= 0x1f && c !== 0x09 && c !== 0x0a && c !== 0x0d) || (c >= 0x7f && c <= 0x9f);
    const bidiOverride = (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069);
    if (!control && !bidiOverride) out += ch;
  }
  return out;
}

function isValidCategory(value: string): value is CategoryId {
  return (VALID_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Picks the authority responsible for a complaint. The rules live in
 * src/lib/authority-routing.ts: a route for (town + category), then a route for
 * the category alone, then the authorities' own `categories` list, always in a
 * fixed order. If nothing matches, the KMC fallback is used, otherwise null.
 * The rules run here (not in SQL) so they also work with the test fake.
 */
async function findResponsibleAuthorityId(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  category: CategoryId,
  townName: string
): Promise<string | null> {
  const { data: routeData, error: routeError } = await supabase
    .from("authority_routes")
    .select("authority_id, category, town_key, priority")
    .eq("category", category);
  if (routeError) {
    // Migration 0009 not run yet, or a temporary problem: fall back to the old category list.
    console.warn("authority_routes lookup failed:", routeError.message);
  }

  const { data, error } = await supabase.from("authorities").select("id, slug, categories");
  if (error) {
    console.error("authority lookup failed:", error.message);
  } else {
    const match = pickAuthorityId(
      category,
      townName,
      routeError ? [] : ((routeData ?? []) as RouteRow[]),
      (data ?? []) as AuthorityRow[]
    );
    if (match) return match;
  }

  console.warn(`No authority matched category "${category}", using fallback "${FALLBACK_AUTHORITY_SLUG}".`);
  const { data: fallback, error: fallbackError } = await supabase
    .from("authorities")
    .select("id")
    .eq("slug", FALLBACK_AUTHORITY_SLUG)
    .maybeSingle();
  if (fallbackError) {
    console.error("fallback authority lookup failed:", fallbackError.message);
    return null;
  }
  return (fallback as { id: string } | null)?.id ?? null;
}

/**
 * POST /api/complaints - receives the 4-step report form (FormData: category,
 * lat, lng, details, photo, turnstileToken), strips EXIF + compresses the
 * photo, finds the responsible authority and saves everything with status
 * "pending_review" (nothing is public until a moderator approves it).
 *
 * Success: 201 { ok: true, id, status, trackingCode }.
 * Failure: 4xx/5xx { ok: false, error, code } and NO tracking code.
 *
 * The public list of complaints is NOT served from here: pages read it
 * through src/app/_lib/data.ts.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    // 0) Refuse an oversized body before reading it. The header can be missing or can lie,
    // so the photo.size / processMedia checks below stay in place.
    const declaredSize = Number(request.headers.get("content-length") ?? 0);
    if (declaredSize > MAX_REQUEST_BYTES) {
      return errorResponse(413, "INVALID_FILE", "File exceeds the 4MB limit.");
    }

    const supabase = getSupabaseAdmin();
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      // Wrong content-type or a broken body is the caller's mistake, not a server error.
      // Answered before any rate-limit row is written and without a log line.
      return errorResponse(400, "INVALID_REQUEST", "Invalid request.");
    }
    const category = String(formData.get("category") ?? "");
    const lat = Number(formData.get("lat"));
    const lng = Number(formData.get("lng"));
    const details = cleanText(String(formData.get("details") ?? "")).trim();
    const photo = formData.get("photo");
    const turnstileToken = formData.get("turnstileToken");

    // 1) Validate input FIRST. An invalid request (bad category, missing
    // photo ...) must never use up someone's daily allowance or reach Turnstile.
    if (!isValidCategory(category)) {
      return errorResponse(400, "INVALID_CATEGORY", "Invalid category.");
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return errorResponse(400, "INVALID_LOCATION", "Invalid location.");
    }
    if (
      lat < KARACHI_BOUNDS.minLat ||
      lat > KARACHI_BOUNDS.maxLat ||
      lng < KARACHI_BOUNDS.minLng ||
      lng > KARACHI_BOUNDS.maxLng
    ) {
      return errorResponse(400, "INVALID_LOCATION", "Location must be within Karachi.");
    }
    if (details.length < DETAILS_MIN_LENGTH || details.length > DETAILS_MAX_LENGTH) {
      return errorResponse(
        400,
        "INVALID_DETAILS",
        `Details must be between ${DETAILS_MIN_LENGTH} and ${DETAILS_MAX_LENGTH} characters.`
      );
    }
    if (!(photo instanceof File) || photo.size === 0) {
      return errorResponse(400, "INVALID_FILE", "A photo is required.");
    }

    // 1b) Cheap READ-ONLY look at the daily limit. A connection that is already over it is refused here,
    // before the captcha call and before any picture is decoded (the expensive parts). Nothing is written, so a
    // request that fails later still costs no allowance; the real count happens in step 4.
    const dailyKey = `complaint:${ipHash}`;
    const earlyLimit = await peekRateLimit(supabase, { key: dailyKey, limit: MAX_COMPLAINTS_PER_IP_PER_DAY, windowMs: ONE_DAY_MS });
    if (earlyLimit.unavailable) {
      return errorResponse(503, "SERVER_ERROR", "Could not check the daily limit. Please try again.");
    }
    if (!earlyLimit.allowed) {
      return errorResponse(429, "RATE_LIMITED", "Too many reports from this connection today. Please try again tomorrow.");
    }

    // 2) Human check (server-side, src/lib/turnstile.ts). Fails closed.
    const human = await verifyTurnstile(turnstileToken, ip);
    if (human === "failed") {
      return errorResponse(403, "CAPTCHA_FAILED", "Human verification failed. Please try again.");
    }
    if (human !== "ok") {
      return errorResponse(503, "CAPTCHA_UNAVAILABLE", "Human verification is not available right now. Please try again later.");
    }

    // 3) Decode and validate the file (no DB or storage write yet), so a
    // corrupt upload does not cost an allowance either.
    let processed;
    try {
      // The pin lets the photo check compare the photo's GPS (if it has any) with the place; only yes / no is kept.
      processed = await processMedia(photo, { pin: { latitude: lat, longitude: lng } });
    } catch (err) {
      // Only our own short, user-safe messages (MediaError) go to the visitor. Anything else is a library or
      // system problem: log a short line, answer generically (no internal text, path or stack).
      if (err instanceof MediaError) return errorResponse(400, "INVALID_FILE", err.message);
      console.error("processMedia failed unexpectedly:", err instanceof Error ? err.name : "unknown");
      return errorResponse(400, "INVALID_FILE", "This file can't be used. Please upload a JPG or PNG photo.");
    }

    // 4) Only now count against the daily limit: every check above passed.
    const rateLimit = await checkRateLimit(supabase, {
      key: dailyKey,
      limit: MAX_COMPLAINTS_PER_IP_PER_DAY,
      windowMs: ONE_DAY_MS,
    });
    if (rateLimit.unavailable) {
      return errorResponse(503, "SERVER_ERROR", "Could not check the daily limit. Please try again.");
    }
    if (!rateLimit.allowed) {
      return errorResponse(429, "RATE_LIMITED", "Too many reports from this connection today. Please try again tomorrow.");
    }

    // 5) The tracking code is made on the SERVER from crypto. A code sent by
    // the browser is never read.
    const trackingCode = generateTrackingCode();
    const trackingCodeHash = hashTrackingCode(trackingCode);

    // Guard against a hash collision instead of overwriting someone's complaint.
    const { data: existing } = await supabase
      .from("complaints")
      .select("id")
      .eq("tracking_code_hash", trackingCodeHash)
      .maybeSingle();
    if (existing) {
      return errorResponse(
        409,
        "DUPLICATE_TRACKING_CODE",
        "Could not generate a unique tracking code - please submit the report again."
      );
    }

    const isSensitive = SENSITIVE_CATEGORIES.includes(category);
    // Sensitive reports never get a looked-up place name or a public pin.
    let areaName = "Location withheld";
    let townName = "Karachi";
    if (!isSensitive) {
      const place = await reverseGeocode(lat, lng);
      areaName = place?.area ?? "Karachi";
      townName = place?.town ?? "Karachi";
    }

    const authorityId = await findResponsibleAuthorityId(supabase, category, townName);

    // 6) Insert the row FIRST (media columns empty), then upload, then fill in
    // the media reference. A failed upload leaves no orphan file, and any
    // later failure removes both the file and the row again.
    const { data: complaint, error: insertError } = await supabase
      .from("complaints")
      .insert({
        category,
        description: details,
        area_name: areaName,
        town_name: townName,
        latitude: lat,
        longitude: lng,
        authority_id: authorityId,
        photo_url: null,
        video_url: null,
        status: "pending_review",
        resolved_by: null,
        is_sensitive: isSensitive,
        tracking_code_hash: trackingCodeHash,
        // Hints for the moderators (migration 0013). Never a reason to refuse the photo, and never the real GPS.
        photo_hash: processed.checks?.hash ?? null,
        photo_gps_match: processed.checks?.gpsMatch ?? null,
        photo_ai_flag: processed.checks?.aiFlag ?? false,
        // The IP hash is deliberately NOT stored on the complaint row: rate
        // limiting uses rate_limit_hits only, so a reporter's IP can never
        // be linked to a specific complaint.
      })
      .select("id, status")
      .single();
    if (insertError || !complaint) {
      console.error("complaint insert failed:", insertError?.message);
      return errorResponse(500, "SERVER_ERROR", "Could not save the report. Please try again.");
    }

    // Sensitive media goes to the PRIVATE bucket (no public read); the rest to the public bucket.
    const bucket = isSensitive ? PRIVATE_MEDIA_BUCKET : MEDIA_BUCKET;
    const storagePath = `reports/${complaint.id}.${processed.extension}`;

    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(storagePath, processed.buffer, { contentType: processed.contentType, upsert: false });
    if (uploadError) {
      console.error("media upload failed, rolling back complaint row:", uploadError.message);
      await supabase.from("complaints").delete().eq("id", complaint.id);
      return errorResponse(500, "SERVER_ERROR", "Could not save the photo. Please try again.");
    }

    // Normal report: the public URL. Sensitive report: a private reference
    // "private:<path>" (a public URL would only give a 403). Only a
    // moderator tool with the service-role key may turn it into a signed URL.
    let mediaValue = `private:${storagePath}`;
    if (!isSensitive) {
      mediaValue = supabase.storage.from(bucket).getPublicUrl(storagePath).data.publicUrl;
    }

    const rollback = async () => {
      await supabase.storage.from(bucket).remove([storagePath]);
      await supabase.from("complaints").delete().eq("id", complaint.id);
    };

    const { error: updateError } = await supabase
      .from("complaints")
      .update({
        photo_url: processed.isVideo ? null : mediaValue,
        video_url: processed.isVideo ? mediaValue : null,
      })
      .eq("id", complaint.id);
    if (updateError) {
      console.error("complaint media update failed, cleaning up:", updateError.message);
      await rollback();
      return errorResponse(500, "SERVER_ERROR", "Could not save the report. Please try again.");
    }

    // The timeline entry is part of a complete report: if it cannot be saved,
    // undo everything so the reporter is never given a code for a half-saved report.
    const { error: statusUpdateError } = await supabase.from("status_updates").insert({
      complaint_id: complaint.id,
      status: "pending_review",
      note: "Report submitted, awaiting moderator review.",
    });
    if (statusUpdateError) {
      console.error("status_updates insert failed, cleaning up:", complaint.id, statusUpdateError.message);
      await rollback();
      return errorResponse(500, "SERVER_ERROR", "Could not save the report. Please try again.");
    }

    return NextResponse.json({ ok: true, id: complaint.id, status: complaint.status, trackingCode }, { status: 201, headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/complaints failed:", err);
    return errorResponse(500, "SERVER_ERROR", "Something went wrong. Please try again.");
  }
}
