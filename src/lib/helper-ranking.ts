import type { SupabaseClient } from "@supabase/supabase-js";
import type { HelperType } from "@/lib/helper-token";
import type { RankingPeriod } from "@/lib/ranking";

/**
 * Helpers ranking. This is a SEPARATE list from the authority ranking (src/lib/ranking.ts):
 * an authority is responsible for a problem, a helper is not. Authorities are never mixed in here.
 *
 * THE SCORE FORMULA LIVES ONLY IN THIS FILE (never in SQL):
 *
 *   score = solved - 5 x rejected
 *
 * - solved   = fixes the community confirmed (claim status "completed").
 * - rejected = fixes the community said no to (claim status "rejected"). A wrong claim costs 5 solved fixes,
 *   so uploading a fake photo does not pay.
 * - Claims that are active, expired, withdrawn or superseded (the department fixed it first) change nothing.
 *
 * The counting is done inside Postgres (helper_ranking_stats, migration 0012). It already skips
 * sensitive complaints and merged duplicates, and returns only verified + active helpers.
 */

export const HELPER_REJECTED_PENALTY = 5;

export type HelperTypeFilter = HelperType | "all";

export interface HelperRanking {
  helperId: string;
  slug: string;
  nameEn: string;
  nameUr: string;
  helperType: HelperType;
  solvedCount: number;
  rejectedCount: number;
  activeCount: number;
  score: number;
}

/** One row of the SQL function public.helper_ranking_stats (see migration 0012). */
export interface HelperStatsRow {
  helper_id: string;
  solved_count: number | string;
  rejected_count: number | string;
  active_count: number | string;
}

interface HelperProfileRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string;
  helper_type: HelperType;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Same periods as the authority ranking (week / month / year / all).
function periodStart(period: RankingPeriod, now = Date.now()): string | null {
  switch (period) {
    case "week":
      return new Date(now - 7 * DAY_MS).toISOString();
    case "month":
      return new Date(now - 30 * DAY_MS).toISOString();
    case "year":
      return new Date(now - 365 * DAY_MS).toISOString();
    default:
      return null;
  }
}

const toCount = (value: number | string | null | undefined): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** The score formula. Pure, so it is easy to test. Example: 7 solved, 1 rejected -> 7 - 5 = 2. */
export function computeHelperScore(input: { solvedCount: number; rejectedCount: number }): number {
  return input.solvedCount - HELPER_REJECTED_PENALTY * input.rejectedCount;
}

/** Best first: higher score, then more solved, then slug A to Z (so the order never changes between reloads). */
export function compareHelperRankings(a: HelperRanking, b: HelperRanking): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** Turns one profile and its raw SQL numbers into the ranking shape. */
export function buildHelperRanking(profile: HelperProfileRow, stats: HelperStatsRow | undefined): HelperRanking {
  const solvedCount = toCount(stats?.solved_count);
  const rejectedCount = toCount(stats?.rejected_count);
  return {
    helperId: profile.id,
    slug: profile.slug,
    nameEn: profile.name_en,
    nameUr: profile.name_ur,
    helperType: profile.helper_type,
    solvedCount,
    rejectedCount,
    activeCount: toCount(stats?.active_count),
    score: computeHelperScore({ solvedCount, rejectedCount }),
  };
}

/**
 * Ranking of verified, active helpers for a period, optionally only one type.
 * Throws if the database cannot be read (the caller answers 500 / 503). Needs migration 0012.
 */
export async function fetchHelperRanking(
  supabase: SupabaseClient,
  period: RankingPeriod = "all",
  type: HelperTypeFilter = "all"
): Promise<HelperRanking[]> {
  let query = supabase
    .from("helper_profiles")
    .select("id, slug, name_en, name_ur, helper_type")
    .eq("is_verified", true)
    .eq("is_active", true);
  if (type !== "all") query = query.eq("helper_type", type);

  const { data: profiles, error: profilesError } = await query;
  if (profilesError) throw profilesError;
  if (!profiles || profiles.length === 0) return [];

  const { data: stats, error: statsError } = await supabase.rpc("helper_ranking_stats", {
    p_since: periodStart(period),
  });
  if (statsError) throw statsError;

  const byHelper = new Map<string, HelperStatsRow>();
  for (const row of (stats ?? []) as HelperStatsRow[]) byHelper.set(row.helper_id, row);

  return (profiles as HelperProfileRow[])
    .map((profile) => buildHelperRanking(profile, byHelper.get(profile.id)))
    .sort(compareHelperRankings);
}
