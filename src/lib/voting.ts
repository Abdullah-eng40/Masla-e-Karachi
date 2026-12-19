import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Community voting rules (used by /api/affected and /api/complaints/[id]).
 *
 * THRESHOLDS - how many votes it takes:
 *   YES: citizen fix claim  -> resolved_community
 *   NO : citizen fix claim  -> back to published (claim rejected)
 *        department "resolved" -> reopened
 * A side also needs MORE votes than the other side. Defaults are 5 / 5 (but see the stricter YES rule for citizen claims below).
 * Override with env VOTE_YES_THRESHOLD / VOTE_NO_THRESHOLD (whole numbers, minimum 3).
 *
 * A CITIZEN "I fixed it" claim needs more yes votes (default 10, env VOTE_CITIZEN_FIX_YES_THRESHOLD,
 * minimum 5), because anybody can start such a claim with any photo. Rejecting a claim, and
 * reopening a department "resolved", keep the lower NO threshold.
 */
function readThreshold(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 3 ? parsed : fallback;
}

export const CONFIRM_YES_THRESHOLD = readThreshold("VOTE_YES_THRESHOLD", 5);
export const CONFIRM_NO_THRESHOLD = readThreshold("VOTE_NO_THRESHOLD", 5);

const parsedCitizenFix = Number.parseInt(process.env.VOTE_CITIZEN_FIX_YES_THRESHOLD ?? "", 10);
export const CITIZEN_FIX_YES_THRESHOLD = Number.isFinite(parsedCitizenFix) && parsedCitizenFix >= 5 ? parsedCitizenFix : 10;

/**
 * A citizen "I fixed it" claim cannot be CONFIRMED by votes until it is at least this old (minutes), however many
 * yes votes it has. Votes are still counted during the wait; the claim is settled by the first vote after the wait.
 * This slows down a fake confirmation (many fresh devices voting at once), gives the burst alert below time to
 * reach the moderators, and gives real neighbours time to vote "no". "no" votes are never delayed.
 * Env VOTE_CITIZEN_FIX_MIN_MINUTES (whole number, 0 = no wait) sets it in every mode. Without it the wait is 60 minutes in
 * PRODUCTION and 0 in development and tests, so `npm run dev` and the older test flows (a claim followed by ten votes
 * a second later) keep working; set the variable to 60 locally to try the real behaviour. Read when used, not at start-up.
 */
export function citizenFixMinReviewMinutes(): number {
  const parsed = Number.parseInt(process.env.VOTE_CITIZEN_FIX_MIN_MINUTES ?? "", 10);
  if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  return process.env.NODE_ENV === "production" ? 60 : 0;
}

/**
 * How many minutes ago the CURRENT citizen fix claim was made (the newest timeline row with that status).
 * null = no readable row (older data): the wait is then skipped. A database problem counts as 0 (too early):
 * when we cannot tell, the claim is NOT confirmed yet (the vote itself is kept).
 */
export async function getCitizenFixClaimAgeMinutes(supabase: SupabaseClient, complaintId: string, now: number = Date.now()): Promise<number | null> {
  const { data, error } = await supabase
    .from("status_updates")
    .select("created_at")
    .eq("complaint_id", complaintId)
    .eq("status", "citizen_fix_pending_verification")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) {
    console.error("claim age lookup failed:", error.message);
    return 0;
  }
  const at = new Date(((data ?? []) as { created_at?: string }[])[0]?.created_at ?? "").getTime();
  if (!Number.isFinite(at)) return null;
  return Math.max(0, (now - at) / 60000);
}

/** "I am affected too" only makes sense while the problem is still open. */
export const AFFECTABLE_STATUSES = ["published", "in_progress", "citizen_fix_pending_verification", "reopened"];

/** yes/no confirmation votes: verify a citizen claim, or challenge a department "resolved". */
export const CONFIRMATION_STATUSES = ["citizen_fix_pending_verification", "resolved_department"];

/** Every status the public can see - anything else (pending_review, rejected) looks "not found". */
export const VOTABLE_PUBLIC_STATUSES = [
  "published",
  "in_progress",
  "citizen_fix_pending_verification",
  "resolved_department",
  "resolved_community",
  "reopened",
];

/**
 * A new device may create at most this many voter identities per IP per day.
 * Kept far BELOW the vote thresholds, so a handful of IPs can never reach one.
 * On shared mobile IPs (CGNAT) a busy IP can hit this - raise it if real users complain.
 */
export const NEW_DEVICES_PER_IP_PER_DAY = 2;

export interface VoteState {
  yes: number;
  no: number;
  affectedCount: number;
  userVote: "yes" | "no" | null;
  userAffected: boolean;
}

async function countVotes(
  supabase: SupabaseClient,
  complaintId: string,
  group: "confirmation" | "affected",
  round: number,
  vote?: "yes" | "no"
): Promise<number> {
  let query = supabase
    .from("complaint_votes")
    .select("id", { count: "exact", head: true })
    .eq("complaint_id", complaintId)
    .eq("vote_group", group)
    .eq("round", round);
  if (vote) query = query.eq("vote", vote);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/** Counts of the CURRENT verification round + this visitor's own votes (voterHash null = unknown visitor). */
export async function getVoteState(
  supabase: SupabaseClient,
  complaintId: string,
  round: number,
  voterHash: string | null
): Promise<VoteState> {
  const [yes, no, affectedCount] = await Promise.all([
    countVotes(supabase, complaintId, "confirmation", round, "yes"),
    countVotes(supabase, complaintId, "confirmation", round, "no"),
    countVotes(supabase, complaintId, "affected", 0),
  ]);

  let userVote: "yes" | "no" | null = null;
  let userAffected = false;

  if (voterHash) {
    const { data: own, error } = await supabase
      .from("complaint_votes")
      .select("vote_group, vote, round")
      .eq("complaint_id", complaintId)
      .eq("voter_hash", voterHash);
    if (error) throw error;

    for (const row of (own ?? []) as { vote_group: string; vote: string; round: number }[]) {
      if (row.vote_group === "affected") userAffected = true;
      if (row.vote_group === "confirmation" && row.round === round && (row.vote === "yes" || row.vote === "no")) {
        userVote = row.vote;
      }
    }
  }

  return { yes, no, affectedCount, userVote, userAffected };
}

/* ------------------------------------------------------------------------------------------------------------
 * Vote-burst alert. Voting is per device, so one person could fake community confirmation. We never block
 * anybody; a sudden burst of yes votes on a citizen "fixed" claim only puts one line in the moderators' inbox.
 * ------------------------------------------------------------------------------------------------------------ */

/** Defaults of detectVoteBurst: this many yes votes inside this many minutes looks unusual. */
export const VOTE_BURST_WINDOW_MINUTES = 30;
export const VOTE_BURST_MIN_VOTES = 8;

/** Every burst alert message starts with this text; it is how the route finds an alert it already sent. */
export const VOTE_BURST_MESSAGE_PREFIX = "Possible vote burst:";

export interface VoteBurstInput {
  /** When each yes vote was saved (ISO string, Date or milliseconds). Unreadable entries are ignored. */
  yesTimes: (string | number | Date)[];
  windowMinutes?: number;
  minVotes?: number;
  /**
   * Optional extra rule. With `ipBuckets` (one network label per yes vote, same order as yesTimes) a burst only counts
   * when the votes inside the window came from at most this many different networks. The site stores no IP, so the
   * API route does not pass these; they exist for callers that do have coarse network labels.
   */
  maxDistinctIpBuckets?: number;
  ipBuckets?: string[];
}

export interface VoteBurstResult {
  burst: boolean;
  /** The most yes votes found inside any single window. */
  count: number;
  windowMinutes: number;
}

/** Pure function: is there a window of `windowMinutes` that holds at least `minVotes` yes votes? */
export function detectVoteBurst({
  yesTimes,
  windowMinutes = VOTE_BURST_WINDOW_MINUTES,
  minVotes = VOTE_BURST_MIN_VOTES,
  maxDistinctIpBuckets,
  ipBuckets,
}: VoteBurstInput): VoteBurstResult {
  const entries = yesTimes
    .map((t, index) => ({ at: new Date(t).getTime(), bucket: ipBuckets?.[index] }))
    .filter((e) => Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at);

  const windowMs = windowMinutes * 60 * 1000;
  const limitBuckets = maxDistinctIpBuckets !== undefined && ipBuckets !== undefined;
  let best = 0;
  let burst = false;
  let start = 0;

  for (let end = 0; end < entries.length; end++) {
    while (entries[end].at - entries[start].at > windowMs) start++;
    const inWindow = end - start + 1;
    if (limitBuckets) {
      const distinct = new Set(entries.slice(start, end + 1).map((e) => e.bucket ?? "")).size;
      if (distinct > (maxDistinctIpBuckets as number)) continue; // many different networks: looks normal
    }
    if (inWindow > best) best = inWindow;
    if (inWindow >= minVotes) burst = true;
  }
  return { burst, count: best, windowMinutes };
}

/** The moderator line: complaint id and counts only - never a voter hash, device id or IP. */
export function buildVoteBurstMessage(complaintId: string, burstCount: number, windowMinutes: number, yes: number, no: number): string {
  return (
    `${VOTE_BURST_MESSAGE_PREFIX} ${burstCount} yes votes within ${windowMinutes} minutes on a citizen fix claim ` +
    `(complaint ${complaintId}). Current round: ${yes} yes, ${no} no. Please review the claim and its after-photo.`
  );
}
