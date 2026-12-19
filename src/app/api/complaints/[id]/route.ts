import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin, MEDIA_BUCKET } from "@/lib/supabase/server";
import { mapComplaintRow, type ComplaintRow } from "@/lib/complaint-mapper";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { DEVICE_COOKIE, readDeviceId, voterHash } from "@/lib/voter";
import { getVoteState } from "@/lib/voting";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { authenticateOfficer, officerCanAccess, writeOfficerAudit } from "@/lib/official-token";
import { getPublicMediaUrl, isUuid, resolveAfterPhotoPath } from "@/lib/media-path";
import { authenticateHelper, helperTypeAllowed, type Helper } from "@/lib/helper-token";
import { claimExpiryDate } from "@/lib/helper-claims";
import { loadComplaintHelperInfo, NEW_HELPER_SETTLED_CLAIMS } from "@/lib/helper-public";
import { hashDistance, processMedia } from "@/lib/image";

export const runtime = "nodejs";

const PUBLIC_STATUSES = [
  "published",
  "in_progress",
  "citizen_fix_pending_verification",
  "resolved_department",
  "resolved_community",
  "reopened",
];

// States from which a citizen may start a new "this is fixed" claim.
const CLAIMABLE_STATUSES = ["published", "in_progress", "reopened"];

// Department rules for an officer: target status -> statuses it may be reached from. pending_review, rejected
// and the resolved_* states can never be set or left through this endpoint.
const DEPARTMENT_TRANSITIONS: Record<string, string[]> = {
  in_progress: ["published", "reopened"],
  resolved_department: ["published", "in_progress", "reopened", "citizen_fix_pending_verification"],
};

const NOTE_MAX_LENGTH = 300;

const NO_STORE = { "Cache-Control": "no-store" };
// Every JSON body of this API is tiny (the longest text is 1000 characters); anything bigger is abuse.
const MAX_BODY_BYTES = 16 * 1024;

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

function fail(status: number, code: string, error: string, headers?: Record<string, string>) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: { ...NO_STORE, ...headers } });
}

/** 503 when the rate limiter itself is broken (still fail closed), 429 when the visitor is over the limit. */
function limited(limit: { unavailable?: boolean }, retryAfter: string, message = "Too many attempts. Try again later.") {
  return limit.unavailable
    ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
    : fail(429, "RATE_LIMITED", message, { "Retry-After": retryAfter });
}

const notFound = () => fail(404, "NOT_FOUND", "Complaint not found.");

/** Trimmed, control characters removed, length capped. Empty -> null. */
function cleanNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, NOTE_MAX_LENGTH);
  return text.length > 0 ? text : null;
}

async function logStatusUpdate(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  complaintId: string,
  status: string,
  note: string | null
) {
  const { error } = await supabase.from("status_updates").insert({ complaint_id: complaintId, status, note });
  if (error) console.error("status_updates insert failed:", error.message);
}

type Supabase = ReturnType<typeof getSupabaseAdmin>;

// Two photos whose 64-bit fingerprints differ in at most this many bits are treated as "the same picture".
const SAME_PHOTO_MAX_DISTANCE = 2;
// A completely flat photo (one colour) gets one of these hashes whatever the colour: it says nothing.
const UNINFORMATIVE_HASHES = ["0000000000000000", "ffffffffffffffff"];

/** Puts a line into the moderators' inbox (contact_messages, admin only). Never throws. */
async function alertModerators(supabase: Supabase, complaintId: string, message: string) {
  try {
    const { error } = await supabase.from("contact_messages").insert({
      kind: "false_complaint",
      message,
      complaint_ref: complaintId,
      complaint_id: complaintId,
    });
    if (error) console.error("moderator alert failed:", error.message);
  } catch (err) {
    console.error("moderator alert failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * Is this photo fingerprint (almost) the same as the photo of ANOTHER complaint?
 * Uses the database function from migration 0016 (checks every complaint, returns only ids). If that function
 * does not exist yet (migration not run) or fails, it falls back to comparing the newest 2000 complaints here,
 * so the check keeps working and a fix is never blocked.
 */
async function usedByAnotherComplaint(supabase: Supabase, complaintId: string, hash: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("find_similar_photo_hashes", {
      p_hash: hash,
      p_max_distance: SAME_PHOTO_MAX_DISTANCE,
      p_exclude: complaintId,
    });
    if (!error && Array.isArray(data)) return data.length > 0;
  } catch {
    // fall through to the old scan
  }

  const { data, error } = await supabase
    .from("complaints")
    .select("id, photo_hash")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw error;
  const rows = (data ?? []) as { id: string; photo_hash: string | null }[];
  return rows.some((r) => {
    if (r.id === complaintId || typeof r.photo_hash !== "string") return false;
    const distance = hashDistance(hash, r.photo_hash);
    return distance !== null && distance <= SAME_PHOTO_MAX_DISTANCE;
  });
}

/**
 * Best-effort photo checks for an "after" photo, after the fix was saved. They only create hints for the
 * moderators and can NEVER stop or undo a fix:
 *  - the stored photo has the same fingerprint as another complaint's photo (or as this complaint's own before photo);
 *  - a helper who is still new (fewer than NEW_HELPER_SETTLED_CLAIMS settled fixes) made the claim: a moderator
 *    should look at the first fixes of every new helper (decision F8).
 * (The stored photo has no GPS or AI marks any more: the upload step removed the EXIF.)
 */
async function checkAfterPhoto(supabase: Supabase, complaintId: string, path: string, helper: Helper | null) {
  const alerts: string[] = [];

  // 1) Same picture as a photo used before. Each part is separate: a problem in one never hides the other.
  try {
    const download = await supabase.storage.from(MEDIA_BUCKET).download(path);
    if (!download.error && download.data) {
      const bytes = Buffer.from(await download.data.arrayBuffer());
      const checked = await processMedia(new File([new Uint8Array(bytes)], "after.jpg", { type: "image/jpeg" }));
      const hash = checked.checks?.hash ?? null;
      if (hash && !UNINFORMATIVE_HASHES.includes(hash)) {
        // Same as this complaint's own before photo.
        const ownRow = await supabase.from("complaints").select("photo_hash").eq("id", complaintId).maybeSingle();
        if (ownRow.error) throw ownRow.error;
        const own = (ownRow.data as { photo_hash: string | null } | null)?.photo_hash ?? null;
        if (own && own === hash) alerts.push("The after photo looks the same as the before photo of this complaint.");
        // Same as the photo of another complaint.
        if (await usedByAnotherComplaint(supabase, complaintId, hash)) {
          alerts.push("The after photo looks the same as the photo of another complaint.");
        }
      }
    }
  } catch (err) {
    console.error("after photo hash check failed:", err instanceof Error ? err.message : err);
  }

  // 2) The first fixes of a new helper always get a look.
  try {
    if (helper) {
      const { data, error } = await supabase
        .from("helper_claims")
        .select("id, status")
        .eq("helper_id", helper.id)
        .in("status", ["completed", "rejected"]);
      if (error) throw error;
      if (((data ?? []) as unknown[]).length < NEW_HELPER_SETTLED_CLAIMS) {
        alerts.push(`New helper "${helper.nameEn}": one of the first fixes, please look at the after photo.`);
      }
    }
  } catch (err) {
    console.error("new helper check failed:", err instanceof Error ? err.message : err);
  }

  if (alerts.length > 0) await alertModerators(supabase, complaintId, `Automatic photo check: ${alerts.join(" ")}`);
}

/**
 * Closes the ACTIVE helper claim(s) of a complaint with a new status (superseded / withdrawn ...).
 * Never throws: the complaint has already changed, so a failure here is only logged.
 */
async function closeActiveClaims(supabase: Supabase, complaintId: string, status: "superseded") {
  try {
    const { error } = await supabase
      .from("helper_claims")
      .update({ status, closed_at: new Date().toISOString() })
      .eq("complaint_id", complaintId)
      .eq("status", "active");
    if (error) console.error("helper claim close failed:", error.message);
  } catch (err) {
    console.error("helper claim close failed:", err instanceof Error ? err.message : err);
  }
}

/** GET /api/complaints/[id] - data for the complaint detail page. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!isUuid(id)) return notFound();
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("complaints")
      .select(
        `id, category, description, area_name, town_name, latitude, longitude, photo_url, video_url,
         after_photo_url, status, resolved_by, created_at, updated_at, is_duplicate_of, is_sensitive,
         verification_round, affected_count, solved_by_helper_id,
         authority:authorities(id, slug, name_en, name_ur, short_name)`
      )
      .eq("id", id.toLowerCase())
      .maybeSingle();
    if (error) throw error;

    // Same 404 for "does not exist" and "not public yet" - nothing to learn from it.
    if (!data || !PUBLIC_STATUSES.includes((data as unknown as ComplaintRow).status)) return notFound();

    const row = data as unknown as ComplaintRow & {
      is_sensitive: boolean;
      verification_round: number | null;
      solved_by_helper_id?: string | null;
    };

    // Only votes of the CURRENT verification round count. userVote comes from the
    // signed device cookie (unknown visitor = null); this GET never sets a cookie.
    const deviceId = readDeviceId(request.cookies.get(DEVICE_COOKIE)?.value);
    const hash = deviceId ? voterHash(deviceId) : null;
    const state = await getVoteState(supabase, row.id, row.verification_round ?? 0, hash);
    const votes = { yes: state.yes, no: state.no, userVote: state.userVote };

    // Sensitive-category reports never expose media, description, street or the exact
    // pin publicly. Only admin endpoints may.
    const safeRow: ComplaintRow = row.is_sensitive
      ? {
          ...row,
          description: "",
          area_name: "Location withheld",
          photo_url: null,
          video_url: null,
          after_photo_url: null,
          latitude: 0,
          longitude: 0,
        }
      : row;

    const helperInfo = await loadComplaintHelperInfo(supabase, row);
    // Per-visitor data (userVote comes from the device cookie): a shared cache must never keep it.
    return NextResponse.json({ complaint: mapComplaintRow(safeRow, votes, helperInfo) }, { headers: NO_STORE });
  } catch (err) {
    console.error("GET /api/complaints/[id] failed:", err);
    return fail(500, "SERVER_ERROR", "Could not load complaint.");
  }
}

/**
 * PATCH /api/complaints/[id]
 *  - action "citizen_mark_fixed": a citizen claims it is fixed. Body:
 *      { action, afterPhotoPath, note? }  (afterPhotoPath = "path" returned by /api/upload;
 *      the older afterPhotoUrl field is still accepted but is validated the same way).
 *      With a header x-helper-token the fix is made by a verified helper (claim + credit, see
 *      lib/helper-token.ts); a wrong token is 401. Without the header it is the anonymous flow.
 *  - action "department_update": an officer of the responsible authority (own access token, see
 *      lib/official-token.ts) moves the complaint on; the action is written to the audit log.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const { id: rawId } = await context.params;

    const read = await readJsonBody(request);
    if (!read.ok) {
      return read.tooLarge
        ? fail(413, "PAYLOAD_TOO_LARGE", "Request is too large.")
        : fail(400, "INVALID_REQUEST", "Invalid request body.");
    }
    const parsed = read.value;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fail(400, "INVALID_REQUEST", "Invalid request body.");
    }
    const body = parsed as Record<string, unknown>;

    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));

    // ---------------------------------------------------------------- department
    if (body.action === "department_update") {
      // Token FIRST, before any complaint lookup: bad token and unknown id
      // therefore look exactly the same to an outsider.
      const limit = await checkRateLimit(supabase, { key: `dept:${ipHash}`, limit: 30, windowMs: 60 * 60 * 1000 });
      if (!limit.allowed) return limited(limit, "3600");

      const provided = request.headers.get("x-official-token") ?? body.officialToken;
      const officer = await authenticateOfficer(supabase, provided);
      if (!officer) return fail(401, "UNAUTHORIZED", "Unauthorized.");

      if (!isUuid(rawId)) return notFound();
      const id = rawId.toLowerCase();

      const target = body.status;
      if (typeof target !== "string" || !Object.hasOwn(DEPARTMENT_TRANSITIONS, target)) {
        return fail(400, "INVALID_STATUS", "Status must be in_progress or resolved_department.");
      }

      const { data: existing, error: fetchError } = await supabase
        .from("complaints")
        .select("id, status, verification_round, authority_id, is_sensitive")
        .eq("id", id)
        .maybeSingle();
      if (fetchError) throw fetchError;
      // A complaint of another authority looks exactly like a missing one.
      if (!existing || !officerCanAccess(officer, (existing.authority_id as string | null) ?? null)) return notFound();

      if (!DEPARTMENT_TRANSITIONS[target].includes(existing.status)) {
        return fail(409, "NOT_ALLOWED_STATE", "This status change is not allowed right now.");
      }

      const now = new Date().toISOString();
      const updatePayload: Record<string, unknown> = { status: target, updated_at: now };

      if (target === "resolved_department") {
        updatePayload.resolved_by = "department";
        updatePayload.resolved_at = now;
        // The department takes the credit: a pending helper claim never becomes "solved by helper".
        updatePayload.solved_by_helper_id = null;
        // New verification round: earlier citizen-claim votes must not count as
        // "still not fixed" votes against this department resolution.
        updatePayload.verification_round = (existing.verification_round ?? 0) + 1;
        const photoInput = body.afterPhotoPath ?? body.afterPhotoUrl;
        if (photoInput) {
          // Defence in depth: a sensitive complaint never gets a public after-photo (/api/upload refuses to create one).
          if (existing.is_sensitive) return fail(400, "INVALID_PHOTO", "That photo is not valid for this complaint.");
          const path = await resolveAfterPhotoPath(supabase, photoInput, "department_after_photo", id);
          if (!path) return fail(400, "INVALID_PHOTO", "That photo is not valid for this complaint.");
          updatePayload.after_photo_url = getPublicMediaUrl(supabase, path);
        }
      }

      // Compare-and-set on status so two officers cannot overwrite each other.
      const { data: updated, error: updateError } = await supabase
        .from("complaints")
        .update(updatePayload)
        .eq("id", id)
        .eq("status", existing.status)
        .eq("verification_round", existing.verification_round ?? 0)
        .select("id");
      if (updateError) throw updateError;
      if (!updated || updated.length === 0) {
        return fail(409, "NOT_ALLOWED_STATE", "The complaint changed meanwhile. Reload and try again.");
      }

      if (target === "resolved_department") await closeActiveClaims(supabase, id, "superseded");

      const note = cleanNote(body.note);
      await logStatusUpdate(supabase, id, target, note);
      await writeOfficerAudit(supabase, officer, "officer_status_changed", {
        complaintId: id,
        details: { from: existing.status, to: target, ...(note ? { note } : {}) },
      });
      return NextResponse.json({ ok: true, status: target }, { headers: NO_STORE });
    }

    // ------------------------------------------------------------------- citizen
    if (body.action === "citizen_mark_fixed") {
      // A helper token in the x-helper-token header turns this into a HELPER fix (credit + claim).
      // No header at all = the old anonymous flow, exactly as before. A header with a wrong token is
      // a 401: it is never silently treated as an anonymous fix.
      const helperHeader = request.headers.get("x-helper-token");
      const asHelper = helperHeader !== null;

      let helper: Helper | null = null;
      if (asHelper) {
        // Rate limit BEFORE the token is looked at, so guessing tokens stays slow.
        const helperLimit = await checkRateLimit(supabase, {
          key: `helper-fix:${ipHash}`,
          limit: 60,
          windowMs: 60 * 60 * 1000,
        });
        if (!helperLimit.allowed) {
          return helperLimit.unavailable
            ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
            : fail(429, "RATE_LIMITED", "Too many attempts. Try again later.", { "Retry-After": "3600" });
        }
        // A database problem throws -> 500, never 401.
        helper = await authenticateHelper(supabase, helperHeader);
        // Non-political site: a "party" helper is refused unless HELPER_ALLOW_PARTY=true (looks like a bad token).
        if (!helper || !helperTypeAllowed(helper.helperType)) return fail(401, "UNAUTHORIZED", "Unauthorized.");
      }

      if (!isUuid(rawId)) return notFound();
      const id = rawId.toLowerCase();

      if (!helper) {
        const ipLimit = await checkRateLimit(supabase, { key: `fix:${ipHash}`, limit: 5, windowMs: 60 * 60 * 1000 });
        if (!ipLimit.allowed) return limited(ipLimit, "3600");

        // Human check. Fails closed: no key in production means no claims.
        // (A verified helper token is the proof for helpers, so only the anonymous flow needs the captcha.)
        const human = await verifyTurnstile(body.turnstileToken, getClientIp(request.headers));
        if (human === "failed") return fail(403, "CAPTCHA_FAILED", "Human verification failed. Please try again.");
        if (human !== "ok") return fail(503, "CAPTCHA_UNAVAILABLE", "Human verification is not available right now.");
      }

      const { data: existing, error: fetchError } = await supabase
        .from("complaints")
        .select("id, status, is_sensitive, verification_round")
        .eq("id", id)
        .maybeSingle();
      if (fetchError) throw fetchError;

      // Unknown id and not-public-yet look identical (no id probing).
      if (!existing || !PUBLIC_STATUSES.includes(existing.status)) return notFound();

      // Sensitive reports never get a publicly stored citizen photo (privacy promise), and never a helper credit.
      if (existing.is_sensitive) {
        return fail(403, "CITIZEN_FIX_NOT_ALLOWED", "This complaint can't be marked as fixed by citizens.");
      }
      if (!CLAIMABLE_STATUSES.includes(existing.status)) {
        return fail(409, "NOT_ALLOWED_STATE", "This complaint can't be marked as fixed right now.");
      }

      // At most 2 fix claims per complaint per day from ONE connection (the per-IP limit above comes
      // first). The key includes the IP hash, so one troublemaker cannot use up the daily allowance
      // of everybody else.
      const complaintLimit = await checkRateLimit(supabase, {
        key: `fix-complaint:${id}:${ipHash}`,
        limit: 2,
        windowMs: 24 * 60 * 60 * 1000,
      });
      if (!complaintLimit.allowed) {
        return limited(complaintLimit, "86400", "This complaint was updated too often today. Try again tomorrow.");
      }

      const path = await resolveAfterPhotoPath(
        supabase,
        body.afterPhotoPath ?? body.afterPhotoUrl,
        "citizen_fix_after_photo",
        id
      );
      if (!path) return fail(400, "INVALID_PHOTO", "Please upload a valid after-photo first.");

      // Who is working on this complaint right now? A claim whose time ran out but that the daily job
      // has not closed yet does not count (same lazy expiry as POST /api/helper/claims).
      const nowIso = new Date().toISOString();
      const { error: expireError } = await supabase
        .from("helper_claims")
        .update({ status: "expired", closed_at: nowIso })
        .eq("complaint_id", id)
        .eq("status", "active")
        .lt("expires_at", nowIso);
      if (expireError) throw expireError;
      const { data: activeData, error: activeError } = await supabase
        .from("helper_claims")
        .select("id, helper_id")
        .eq("complaint_id", id)
        .eq("status", "active")
        .maybeSingle();
      if (activeError) throw activeError;
      const activeClaim = activeData as { id: string; helper_id: string } | null;

      // Another helper is already working on it (F9: an anonymous fix is refused too, while a claim runs).
      if (activeClaim && (!helper || activeClaim.helper_id !== helper.id)) {
        return fail(409, "CLAIMED_BY_OTHER", "Someone is already working on this complaint.");
      }

      // The claim stays active while the community votes; give it a fresh period so the daily job
      // does not expire it in the middle of the vote.
      const claimExpiresAt = claimExpiryDate().toISOString();
      let createdClaimId: string | null = null;
      if (helper && !activeClaim) {
        // No claim yet: the helper fixed it directly, so make the record now (the unique index allows
        // one active claim per complaint; a clash means somebody claimed it a moment ago).
        const { data: inserted, error: insertError } = await supabase
          .from("helper_claims")
          .insert({
            complaint_id: id,
            helper_id: helper.id,
            status: "active",
            claimed_at: nowIso,
            expires_at: claimExpiresAt,
          })
          .select("id");
        if (insertError) {
          if ((insertError as { code?: string }).code === "23505") {
            return fail(409, "CLAIMED_BY_OTHER", "Someone is already working on this complaint.");
          }
          throw insertError;
        }
        createdClaimId = (inserted as { id: string }[] | null)?.[0]?.id ?? null;
      }

      const round = typeof existing.verification_round === "number" ? existing.verification_round : 0;

      // Compare-and-set: only one of several parallel claims can win, and the
      // round counter goes up exactly once per new claim.
      const { data: updated, error: updateError } = await supabase
        .from("complaints")
        .update({
          status: "citizen_fix_pending_verification",
          after_photo_url: getPublicMediaUrl(supabase, path),
          // Tentative - only counted once the community confirms via /api/affected.
          resolved_by: "community",
          solved_by_helper_id: helper ? helper.id : null,
          verification_round: round + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("status", existing.status)
        .eq("verification_round", round)
        .select("id");
      if (updateError || !updated || updated.length === 0) {
        // The fix did not go through: a claim created only for it must not stay behind.
        if (createdClaimId) {
          const { error: undoError } = await supabase
            .from("helper_claims")
            .update({ status: "withdrawn", closed_at: new Date().toISOString() })
            .eq("id", createdClaimId);
          if (undoError) console.error("helper claim undo failed:", undoError.message);
        }
        if (updateError) throw updateError;
        return fail(409, "NOT_ALLOWED_STATE", "This complaint can't be marked as fixed right now.");
      }

      if (helper && activeClaim) {
        const { error: extendError } = await supabase
          .from("helper_claims")
          .update({ expires_at: claimExpiresAt })
          .eq("id", activeClaim.id);
        if (extendError) console.error("helper claim extend failed:", extendError.message);
      }

      // Hints for the moderators only; never changes the result of this request.
      await checkAfterPhoto(supabase, id, path, helper);

      await logStatusUpdate(
        supabase,
        id,
        "citizen_fix_pending_verification",
        cleanNote(body.note) ??
          (helper
            ? `${helper.nameEn} claims this problem has been fixed - awaiting community verification.`
            : "A citizen claims this problem has been fixed - awaiting community verification.")
      );

      return NextResponse.json({ ok: true, status: "citizen_fix_pending_verification" }, { headers: NO_STORE });
    }

    return fail(400, "UNKNOWN_ACTION", "Unknown action.");
  } catch (err) {
    console.error("PATCH /api/complaints/[id] failed:", err);
    return fail(500, "SERVER_ERROR", "Could not update complaint.");
  }
}
