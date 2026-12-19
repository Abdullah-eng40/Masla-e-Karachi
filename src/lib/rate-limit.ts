import type { SupabaseClient } from "@supabase/supabase-js";

export interface RateLimitOptions {
  /** e.g. `complaint:${ipHash}` - unique per (action, actor). */
  key: string;
  /** max hits allowed inside the window */
  limit: number;
  /** sliding window size, in ms */
  windowMs: number;
  /**
   * What to do when the rate_limit_hits table cannot be reached.
   *  - "closed" (default): refuse the request. Use this for every WRITE endpoint,
   *    otherwise a broken table would silently switch spam protection off.
   *  - "open": let the request through (only for harmless read endpoints).
   */
  onError?: "open" | "closed";
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** true when the limiter itself failed (DB problem). Callers can answer 503 instead of 429. */
  unavailable?: boolean;
}

// Rows older than this can never matter (the longest window used is 24h), so they get cleaned up.
export const RATE_LIMIT_KEEP_MS = 2 * 24 * 60 * 60 * 1000;
// Small chance per request to clean old rows, as a fallback if the cron is not running.
const OPPORTUNISTIC_CLEANUP_PROBABILITY = 0.01;

function failure(onError: RateLimitOptions["onError"], limit: number): RateLimitResult {
  if (onError === "open") return { allowed: true, remaining: limit, unavailable: true };
  return { allowed: false, remaining: 0, unavailable: true };
}

/** Number of hits for `key` inside the window. Returns null if the query failed. */
async function countHits(supabase: SupabaseClient, key: string, windowMs: number): Promise<number | null> {
  const windowStart = new Date(Date.now() - windowMs).toISOString();
  const { count, error } = await supabase
    .from("rate_limit_hits")
    .select("id", { count: "exact", head: true })
    .eq("bucket_key", key)
    .gte("created_at", windowStart);
  if (error) {
    console.error("rate-limit count failed:", error.message);
    return null;
  }
  return count ?? 0;
}

/**
 * READ-ONLY check: is this actor still under the limit? Nothing is written, so
 * an invalid or rejected request that only peeks never uses up an allowance.
 * Use it for an early "you are already blocked" answer, then call
 * recordRateLimit() / checkRateLimit() only once validation has passed.
 */
export async function peekRateLimit(
  supabase: SupabaseClient,
  { key, limit, windowMs, onError = "closed" }: RateLimitOptions
): Promise<RateLimitResult> {
  const used = await countHits(supabase, key, windowMs);
  if (used === null) return failure(onError, limit);
  return { allowed: used < limit, remaining: Math.max(0, limit - used) };
}

/** Writes ONE hit for `key`. Returns the row id, or null if the write failed. */
export async function recordRateLimit(supabase: SupabaseClient, key: string): Promise<string | null> {
  const { data, error } = await supabase.from("rate_limit_hits").insert({ bucket_key: key }).select("id").single();
  if (error || !data) {
    console.error("rate-limit insert failed:", error?.message);
    return null;
  }
  return data.id as string;
}

/**
 * Serverless-safe sliding-window limiter backed by the `rate_limit_hits`
 * table (an in-memory counter would NOT work on Vercel, where every call can
 * land on a fresh instance).
 *
 * Call this ONLY AFTER the request has passed validation (category, location,
 * captcha, file check ...). A bad request must never cost the user an
 * allowance.
 *
 * Order: the hit is recorded FIRST, counted second. Counting first and
 * inserting later would let parallel requests all read "0 used" and all slip
 * through. A blocked attempt removes its own row again, so hammering the
 * button never extends someone's lockout.
 *
 * If the table has a problem the default is FAIL CLOSED (see onError).
 */
export async function checkRateLimit(
  supabase: SupabaseClient,
  { key, limit, windowMs, onError = "closed" }: RateLimitOptions
): Promise<RateLimitResult> {
  const hitId = await recordRateLimit(supabase, key);
  if (!hitId) return failure(onError, limit);

  const used = await countHits(supabase, key, windowMs);
  if (used === null) {
    // Could not count: do not leave a phantom hit behind for a request we refuse.
    if (onError !== "open") await supabase.from("rate_limit_hits").delete().eq("id", hitId);
    return failure(onError, limit);
  }

  if (used > limit) {
    await supabase.from("rate_limit_hits").delete().eq("id", hitId);
    return { allowed: false, remaining: 0 };
  }

  if (Math.random() < OPPORTUNISTIC_CLEANUP_PROBABILITY) {
    await purgeOldHits(supabase);
  }

  return { allowed: true, remaining: Math.max(0, limit - used) };
}

export interface RateLimitCostOptions extends RateLimitOptions {
  /** How many units this one request uses (for example the number of tracking codes it asks about). At least 1. */
  cost: number;
}

/**
 * Same sliding window as checkRateLimit(), but ONE request can use up several units (`cost`).
 * Example: /api/my-complaints costs one unit per tracking code, so asking about 30 codes in one request uses
 * as much of the allowance as 30 single guesses (otherwise batching would make guessing codes 30 times easier).
 *
 * `cost` rows are written in ONE insert, then the hits are counted. If the actor is over the limit, exactly the
 * rows of this request are removed again (never rows of earlier requests), so hammering never extends a lockout.
 * A cost larger than the whole limit can never be allowed: it is refused without writing anything.
 * Same result shape and same fail-closed behaviour as checkRateLimit().
 */
export async function checkRateLimitCost(
  supabase: SupabaseClient,
  { key, limit, windowMs, cost, onError = "closed" }: RateLimitCostOptions
): Promise<RateLimitResult> {
  const units = Math.max(1, Math.ceil(Number.isFinite(cost) ? cost : 1));
  if (units > limit) return { allowed: false, remaining: 0 };

  const { data, error } = await supabase
    .from("rate_limit_hits")
    .insert(Array.from({ length: units }, () => ({ bucket_key: key })))
    .select("id");
  const ids = Array.isArray(data) ? (data as { id: string }[]).map((row) => row.id) : [];
  if (error || ids.length !== units) {
    console.error("rate-limit insert failed:", error?.message ?? "unexpected number of rows");
    // A half-written request must not leave hits behind for a request we refuse.
    if (ids.length > 0 && onError !== "open") await supabase.from("rate_limit_hits").delete().in("id", ids);
    return failure(onError, limit);
  }

  const used = await countHits(supabase, key, windowMs);
  if (used === null) {
    if (onError !== "open") await supabase.from("rate_limit_hits").delete().in("id", ids);
    return failure(onError, limit);
  }

  if (used > limit) {
    await supabase.from("rate_limit_hits").delete().in("id", ids);
    return { allowed: false, remaining: 0 };
  }

  if (Math.random() < OPPORTUNISTIC_CLEANUP_PROBABILITY) {
    await purgeOldHits(supabase);
  }

  return { allowed: true, remaining: Math.max(0, limit - used) };
}

/**
 * Deletes rate-limit rows older than `olderThanMs` (default 2 days).
 * Called every night by /api/cron/overdue; checkRateLimit() also calls it now and then as a fallback.
 * Returns how many rows were deleted; never throws (a failed cleanup must not break a request).
 */
export async function purgeOldHits(supabase: SupabaseClient, olderThanMs: number = RATE_LIMIT_KEEP_MS): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - olderThanMs).toISOString();
    const { count, error } = await supabase
      .from("rate_limit_hits")
      .delete({ count: "exact" })
      .lt("created_at", cutoff);
    if (error) {
      console.error("rate-limit purge failed:", error.message);
      return 0;
    }
    return count ?? 0;
  } catch (err) {
    console.error("rate-limit purge failed:", err);
    return 0;
  }
}
