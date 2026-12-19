import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin, MEDIA_BUCKET } from "@/lib/supabase/server";
import { getClientIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { getMediaPathFromPublicUrl, isUuid } from "@/lib/media-path";
import { verifyTurnstile } from "@/lib/turnstile";
import {
  createDeviceCookie,
  DEVICE_COOKIE,
  DEVICE_COOKIE_MAX_AGE_S,
  readDeviceId,
  voteIpKey,
  voterHash,
} from "@/lib/voter";
import {
  AFFECTABLE_STATUSES,
  buildVoteBurstMessage,
  citizenFixMinReviewMinutes,
  CITIZEN_FIX_YES_THRESHOLD,
  CONFIRMATION_STATUSES,
  CONFIRM_NO_THRESHOLD,
  CONFIRM_YES_THRESHOLD,
  detectVoteBurst,
  getCitizenFixClaimAgeMinutes,
  getVoteState,
  NEW_DEVICES_PER_IP_PER_DAY,
  VOTABLE_PUBLIC_STATUSES,
  VOTE_BURST_MESSAGE_PREFIX,
  VOTE_BURST_MIN_VOTES,
  VOTE_BURST_WINDOW_MINUTES,
} from "@/lib/voting";

export const runtime = "nodejs";

type Supabase = ReturnType<typeof getSupabaseAdmin>;
type VoteChoice = "yes" | "no" | "affected";

interface ComplaintForVote {
  id: string;
  status: string;
  verification_round: number | null;
  after_photo_url?: string | null;
  /** Helper who made the (pending) fix claim, if any (migration 0012). */
  solved_by_helper_id?: string | null;
}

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
function limited(limit: { unavailable?: boolean }, retryAfter: string, message: string) {
  return limit.unavailable
    ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
    : fail(429, "RATE_LIMITED", message, { "Retry-After": retryAfter });
}

const notFound = () => fail(404, "NOT_FOUND", "Complaint not found.");

async function logStatusUpdate(supabase: Supabase, complaintId: string, status: string, note: string) {
  const { error } = await supabase.from("status_updates").insert({ complaint_id: complaintId, status, note });
  if (error) console.error("status_updates insert failed:", error.message);
}

/**
 * Settles the helper claim behind a citizen fix once the community has decided: yes -> "completed",
 * no -> "rejected". Only the claim of the helper who made THIS fix is touched (an older expired claim of
 * somebody else is left alone). The complaint has already changed, so a problem here is only logged.
 */
async function closeHelperClaim(supabase: Supabase, complaintId: string, helperId: string, status: "completed" | "rejected") {
  try {
    const { data, error } = await supabase
      .from("helper_claims")
      .select("id, claimed_at")
      .eq("complaint_id", complaintId)
      .eq("helper_id", helperId)
      .in("status", ["active", "expired"])
      .order("claimed_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const claim = ((data ?? []) as { id: string }[])[0];
    if (!claim) return;
    const { error: updateError } = await supabase
      .from("helper_claims")
      .update({ status, closed_at: new Date().toISOString() })
      .eq("id", claim.id);
    if (updateError) throw updateError;
  } catch (err) {
    console.error("helper claim close failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * Once enough yes/no votes of the CURRENT round are in, the status moves on
 * Thresholds: lib/voting.ts
 * (a citizen claim needs the higher CITIZEN_FIX_YES_THRESHOLD).
 *  - citizen_fix_pending_verification + yes  -> resolved_community (a helper claim becomes "completed")
 *  - citizen_fix_pending_verification + no   -> published (claim rejected; a helper claim becomes "rejected"
 *                                               and solved_by_helper_id is cleared)
 *  - resolved_department + no                -> reopened (false resolution)
 * Every change is compare-and-set on (status, verification_round), so two
 * parallel votes cannot apply it twice. A reopen also starts a NEW round, so
 * the votes that caused it never count against the department's next "resolved".
 * Returns the new status, or null when nothing changed.
 */
async function maybeResolveByConsensus(
  supabase: Supabase,
  complaint: ComplaintForVote,
  round: number,
  yes: number,
  no: number
): Promise<string | null> {
  const now = new Date().toISOString();
  let update: Record<string, unknown> | null = null;
  let newStatus = "";
  let note = "";

  if (complaint.status === "citizen_fix_pending_verification") {
    if (yes >= CITIZEN_FIX_YES_THRESHOLD && yes > no) {
      // Too early? A claim younger than the minimum wait is not confirmed yet, however many yes votes it has.
      const age = await getCitizenFixClaimAgeMinutes(supabase, complaint.id);
      if (age !== null && age < citizenFixMinReviewMinutes()) return null;
      newStatus = "resolved_community";
      note = "Community confirmed the citizen fix.";
      update = { status: newStatus, resolved_by: "community", resolved_at: now, updated_at: now };
    } else if (no >= CONFIRM_NO_THRESHOLD && no > yes) {
      newStatus = "published";
      note = "Community rejected the citizen 'fixed' claim - still unresolved.";
      // The helper credit goes away together with the claim.
      update = { status: newStatus, resolved_by: null, after_photo_url: null, solved_by_helper_id: null, updated_at: now };
    }
  } else if (complaint.status === "resolved_department" && no >= CONFIRM_NO_THRESHOLD && no > yes) {
    newStatus = "reopened";
    note = "Community says this was not actually resolved - reopened as a false resolution.";
    update = { status: newStatus, resolved_by: null, resolved_at: null, verification_round: round + 1, updated_at: now };
  }

  if (!update) return null;

  const { data: changed, error } = await supabase
    .from("complaints")
    .update(update)
    .eq("id", complaint.id)
    .eq("status", complaint.status)
    .eq("verification_round", round)
    .select("id");
  if (error) throw error;
  if (!changed || changed.length === 0) return null; // somebody else already moved it

  await logStatusUpdate(supabase, complaint.id, newStatus, note);

  // A rejected citizen claim no longer needs its public after-photo: remove the file too.
  if (complaint.status === "citizen_fix_pending_verification" && newStatus === "published") {
    await removeAfterPhotoFile(supabase, complaint.after_photo_url);
  }

  // Helper credit: the claim behind the citizen fix is completed (yes) or rejected (no).
  if (complaint.status === "citizen_fix_pending_verification" && complaint.solved_by_helper_id) {
    await closeHelperClaim(
      supabase,
      complaint.id,
      complaint.solved_by_helper_id,
      newStatus === "resolved_community" ? "completed" : "rejected"
    );
  }
  return newStatus;
}

/**
 * Voting is per device, so a sudden burst of yes votes on a citizen "fixed" claim may be faked confirmation.
 * Nobody is blocked: ONE line goes into the moderators' inbox (contact_messages, same table as the other alerts),
 * once per complaint. The line holds the complaint id and counts only - no voter hash, device id or IP.
 * Never throws and never changes the vote result, the status or the response.
 */
async function alertOnVoteBurst(supabase: Supabase, complaintId: string, round: number, yes: number, no: number) {
  try {
    if (yes < VOTE_BURST_MIN_VOTES) return; // cheap check first: too few votes to be a burst
    const { data: votes, error } = await supabase
      .from("complaint_votes")
      .select("created_at")
      .eq("complaint_id", complaintId)
      .eq("vote_group", "confirmation")
      .eq("round", round)
      .eq("vote", "yes");
    if (error) throw error;
    const result = detectVoteBurst({ yesTimes: ((votes ?? []) as { created_at: string }[]).map((v) => v.created_at) });
    if (!result.burst) return;

    // Dedupe: no second alert for the same complaint (only supported query methods; the text check is done here).
    const { data: sent, error: sentError } = await supabase
      .from("contact_messages")
      .select("id, message")
      .eq("kind", "general")
      .eq("complaint_id", complaintId);
    if (sentError) throw sentError;
    if (((sent ?? []) as { message: string }[]).some((m) => m.message.startsWith(VOTE_BURST_MESSAGE_PREFIX))) return;

    const { error: insertError } = await supabase.from("contact_messages").insert({
      kind: "general",
      message: buildVoteBurstMessage(complaintId, result.count, VOTE_BURST_WINDOW_MINUTES, yes, no),
      complaint_ref: complaintId,
      complaint_id: complaintId,
    });
    if (insertError) throw insertError;
  } catch (err) {
    console.error("vote burst alert failed:", err instanceof Error ? err.message : err);
  }
}

/** Best effort: a file that cannot be removed now is picked up by the daily cleanup cron. */
async function removeAfterPhotoFile(supabase: Supabase, url: string | null | undefined) {
  const path = getMediaPathFromPublicUrl(supabase, url);
  if (!path) return;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([path]);
  if (error) console.error("after-photo removal failed:", path, error.message);
}

/**
 * GET /api/affected?complaintId=<uuid> - helper for the UI: current-round
 * counts plus THIS visitor's own vote state. Read-only: it never sets a cookie.
 */
export async function GET(request: NextRequest) {
  try {
    const complaintId = request.nextUrl.searchParams.get("complaintId") ?? "";
    if (!isUuid(complaintId)) return notFound();
    const id = complaintId.toLowerCase();

    const supabase = getSupabaseAdmin();
    const { data: complaint, error } = await supabase
      .from("complaints")
      .select("id, status, verification_round")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!complaint || !VOTABLE_PUBLIC_STATUSES.includes(complaint.status)) return notFound();

    const round = complaint.verification_round ?? 0;
    const deviceId = readDeviceId(request.cookies.get(DEVICE_COOKIE)?.value);
    const hash = deviceId ? voterHash(deviceId) : null;
    const state = await getVoteState(supabase, id, round, hash);

    // userVote belongs to this visitor (device cookie): never cache it.
    return NextResponse.json({ ok: true, status: complaint.status, ...state }, { headers: NO_STORE });
  } catch (err) {
    console.error("GET /api/affected failed:", err);
    return fail(500, "SERVER_ERROR", "Could not load votes.");
  }
}

/**
 * POST /api/affected - body { complaintId, vote: "yes" | "no" | "affected" }.
 *  - "affected": "I am affected too", only on open problems.
 *  - "yes"/"no": community confirmation, only while a
 *    citizen fix awaits verification, or to challenge a department "resolved".
 * One vote per (complaint, voter, type, round); a visitor may switch yes/no inside a round.
 * Voter = HMAC(signed device cookie) - see lib/voter.ts. Pending/rejected/unknown
 * complaints all answer 404, so ids cannot be probed.
 *
 * Protection against cheating WITHOUT a login (each step answers 429 / 403 / 503, always fail closed):
 *  1. Turnstile on every vote, checked on the server.
 *  2. 60 votes per hour per connection, 20 per hour per connection and complaint (an IPv6 /64 counts as ONE connection).
 *  3. A browser without a valid device cookie gets a new voter identity only NEW_DEVICES_PER_IP_PER_DAY times a day.
 *  4. One voter: 12 changes per hour on one complaint, one counted vote per round.
 *  5. A citizen fix claim cannot be confirmed in its first citizenFixMinReviewMinutes() (lib/voting.ts, 60 in production), and a burst of
 *     yes votes puts one line in the moderators' inbox.
 * Still possible: a determined person with many networks (mobile data, several SIMs, friends) and many browsers can collect
 * votes slowly, a few per day per network. The safety net is the wait plus the alert, real neighbours voting "no" (5 are enough
 * to reject a claim) and the moderators reading the inbox. Moderators have no button yet to cancel a community confirmation
 * after it happened (see the report), so the alert must be read the same day.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const supabase = getSupabaseAdmin();
    const ip = getClientIp(request.headers);
    const ipKey = voteIpKey(ip);

    const ipLimit = await checkRateLimit(supabase, { key: `vote:${ipKey}`, limit: 60, windowMs: 60 * 60 * 1000 });
    if (!ipLimit.allowed) {
      return ipLimit.unavailable
        ? fail(503, "SERVER_ERROR", "Service temporarily unavailable.")
        : fail(429, "RATE_LIMITED", "Too many votes, please slow down.", { "Retry-After": "3600" });
    }

    const read = await readJsonBody(request);
    if (!read.ok && read.tooLarge) return fail(413, "PAYLOAD_TOO_LARGE", "Request is too large.");
    const body = (read.ok && read.value && typeof read.value === "object" ? read.value : null) as {
      complaintId?: unknown;
      vote?: unknown;
    } | null;
    if (!body || !isUuid(body.complaintId) || !["yes", "no", "affected"].includes(String(body.vote))) {
      return fail(400, "INVALID_REQUEST", "Invalid request.");
    }
    const complaintId = body.complaintId.toLowerCase();
    const vote = body.vote as VoteChoice;

    // Human check on every vote. It comes after the per-IP limit above and before any
    // complaint is read. Fails closed.
    const human = await verifyTurnstile((body as { turnstileToken?: unknown }).turnstileToken, ip);
    if (human === "failed") return fail(403, "CAPTCHA_FAILED", "Human verification failed. Please try again.");
    if (human !== "ok") return fail(503, "CAPTCHA_UNAVAILABLE", "Human verification is not available right now.");

    const { data, error: complaintError } = await supabase
      .from("complaints")
      .select("id, status, verification_round, after_photo_url, solved_by_helper_id")
      .eq("id", complaintId)
      .maybeSingle();
    if (complaintError) throw complaintError;
    const complaint = data as ComplaintForVote | null;

    if (!complaint || !VOTABLE_PUBLIC_STATUSES.includes(complaint.status)) return notFound();

    const allowed = vote === "affected" ? AFFECTABLE_STATUSES : CONFIRMATION_STATUSES;
    if (!allowed.includes(complaint.status)) {
      return fail(409, "NOT_ALLOWED_STATE", "Voting is not open for this complaint right now.");
    }

    // Voter identity. A first-time device gets a signed cookie, but only a few per IP per day.
    let deviceId = readDeviceId(request.cookies.get(DEVICE_COOKIE)?.value);
    let newCookieValue: string | null = null;
    if (!deviceId) {
      const deviceLimit = await checkRateLimit(supabase, {
        key: `vote-newdevice:${ipKey}`,
        limit: NEW_DEVICES_PER_IP_PER_DAY,
        windowMs: 24 * 60 * 60 * 1000,
      });
      if (!deviceLimit.allowed) {
        return limited(deviceLimit, "86400", "Too many new voters from this network today. Try again later.");
      }
      const created = createDeviceCookie();
      deviceId = created.deviceId;
      newCookieValue = created.cookieValue;
    }
    const voter = voterHash(deviceId);

    // Stops yes/no flip-flopping on one complaint.
    const voterLimit = await checkRateLimit(supabase, {
      key: `vote-complaint:${voter}:${complaintId}`,
      limit: 12,
      windowMs: 60 * 60 * 1000,
    });
    if (!voterLimit.allowed) return limited(voterLimit, "3600", "You changed your vote too often. Try again later.");

    // Per connection AND complaint: one network (an IPv6 /64 counts as one) cannot pile its identities onto one complaint.
    const networkLimit = await checkRateLimit(supabase, {
      key: `vote-ip-complaint:${ipKey}:${complaintId}`,
      limit: 20,
      windowMs: 60 * 60 * 1000,
    });
    if (!networkLimit.allowed) return limited(networkLimit, "3600", "Too many votes on this complaint from this network. Try again later.");

    const round = complaint.verification_round ?? 0;

    // "affected" votes are not tied to a verification round (always round 0).
    const voteRound = vote === "affected" ? 0 : round;
    const { error: upsertError } = await supabase.from("complaint_votes").upsert(
      {
        complaint_id: complaintId,
        voter_hash: voter,
        vote_group: vote === "affected" ? "affected" : "confirmation",
        vote,
        round: voteRound,
      },
      { onConflict: "complaint_id,voter_hash,vote_group,round" }
    );
    if (upsertError) throw upsertError;

    let payload: Record<string, unknown>;

    if (vote === "affected") {
      const state = await getVoteState(supabase, complaintId, round, voter);
      await supabase.from("complaints").update({ affected_count: state.affectedCount }).eq("id", complaintId);
      payload = { ok: true, affectedCount: state.affectedCount, userAffected: true, status: complaint.status };
    } else {
      const before = await getVoteState(supabase, complaintId, round, voter);
      const newStatus = await maybeResolveByConsensus(supabase, complaint, round, before.yes, before.no);
      if (vote === "yes" && complaint.status === "citizen_fix_pending_verification") {
        await alertOnVoteBurst(supabase, complaintId, round, before.yes, before.no);
      }
      payload = {
        ok: true,
        yes: before.yes,
        no: before.no,
        userVote: vote,
        affectedCount: before.affectedCount,
        status: newStatus ?? complaint.status,
        statusChanged: newStatus !== null,
        thresholds: {
          yes: complaint.status === "citizen_fix_pending_verification" ? CITIZEN_FIX_YES_THRESHOLD : CONFIRM_YES_THRESHOLD,
          no: CONFIRM_NO_THRESHOLD,
        },
      };
    }

    const response = NextResponse.json(payload, { headers: NO_STORE });
    if (newCookieValue) {
      response.cookies.set({
        name: DEVICE_COOKIE,
        value: newCookieValue,
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: DEVICE_COOKIE_MAX_AGE_S,
      });
    }
    return response;
  } catch (err) {
    console.error("POST /api/affected failed:", err);
    return fail(500, "SERVER_ERROR", "Could not save your vote.");
  }
}
