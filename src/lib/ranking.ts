import type { SupabaseClient } from "@supabase/supabase-js";

export type RankingPeriod = "week" | "month" | "year" | "all";

export interface AuthorityRanking {
  authorityId: string;
  shortName: string;
  nameEn: string;
  nameUr: string;
  totalReceived: number;
  totalResolved: number;
  resolvedPercent: number;
  avgResolutionDays: number | null;
  pendingCount: number;
  overdueCount: number;
  reopenedCount: number;
  score: number;
}

/** One row of the SQL function public.authority_ranking_stats (see migration 0004). */
export interface AuthorityStatsRow {
  authority_id: string;
  total_received: number | string;
  total_resolved: number | string;
  avg_resolution_days: number | string | null;
  pending_count: number | string;
  overdue_count: number | string;
  reopened_count: number | string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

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

/**
 * The score formula. Pure, so it is easy to test.
 *
 *   score = resolved%  -  2 x avgResolutionDays  -  3 x overdueCount  -  5 x reopenedCount
 *
 * - Likes play no part (fake likes could skew it).
 * - Only fixes done BY the department count as "resolved" for it; a citizen
 *   fix neither helps nor hurts.
 * - overdueCount = problems that are overdue AND still unresolved (reopened
 *   ones included). A late problem that the department later fixes stops
 *   counting as overdue; the history stays in complaints.was_overdue.
 * - Days are counted from published_at (not created_at), so time spent
 *   waiting in moderation never hurts an authority.
 *
 * Worked example (simple case): 4 complaints received, 3 resolved by the
 * department in 2 days on average, 1 still open and overdue, none reopened:
 *   resolved% = 3 / 4 = 75.0
 *   score     = 75.0 - 2 x 2 - 3 x 1 - 5 x 0 = 68.0
 */
export function computeScore(input: {
  resolvedPercent: number;
  avgResolutionDays: number | null;
  overdueCount: number;
  reopenedCount: number;
}): number {
  const score =
    input.resolvedPercent -
    (input.avgResolutionDays ?? 0) * 2 -
    input.overdueCount * 3 -
    input.reopenedCount * 5;
  return Math.round(score * 10) / 10;
}

const toInt = (value: number | string | null | undefined): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Turns the raw SQL numbers of one authority into the public ranking shape. */
export function buildAuthorityRanking(
  authority: { id: string; short_name: string; name_en: string; name_ur: string },
  stats: AuthorityStatsRow | undefined
): AuthorityRanking {
  const totalReceived = toInt(stats?.total_received);
  const totalResolved = toInt(stats?.total_resolved);
  const overdueCount = toInt(stats?.overdue_count);
  const reopenedCount = toInt(stats?.reopened_count);
  const pendingCount = toInt(stats?.pending_count);

  const avgRaw = stats?.avg_resolution_days;
  const avgResolutionDays =
    avgRaw === null || avgRaw === undefined || !Number.isFinite(Number(avgRaw))
      ? null
      : Math.round(Number(avgRaw) * 10) / 10;

  const resolvedPercent = totalReceived > 0 ? Math.round((totalResolved / totalReceived) * 1000) / 10 : 0;

  return {
    authorityId: authority.id,
    shortName: authority.short_name,
    nameEn: authority.name_en,
    nameUr: authority.name_ur,
    totalReceived,
    totalResolved,
    resolvedPercent,
    avgResolutionDays,
    pendingCount,
    overdueCount,
    reopenedCount,
    score: computeScore({ resolvedPercent, avgResolutionDays, overdueCount, reopenedCount }),
  };
}

/**
 * Ranking of all authorities for a period. The heavy counting is done inside
 * Postgres (one row per authority comes back), so it no longer reads every
 * complaint into memory. Needs migration 0004_ranking_overdue.sql.
 * The /api/rankings response is cached for 5 minutes at the edge.
 */
export async function getAuthorityRankings(
  supabase: SupabaseClient,
  period: RankingPeriod = "all"
): Promise<AuthorityRanking[]> {
  const { data: authorities, error: authoritiesError } = await supabase
    .from("authorities")
    .select("id, short_name, name_en, name_ur");
  if (authoritiesError) throw authoritiesError;
  if (!authorities || authorities.length === 0) return [];

  const { data: stats, error: statsError } = await supabase.rpc("authority_ranking_stats", {
    p_since: periodStart(period),
  });
  if (statsError) throw statsError;

  const byAuthority = new Map<string, AuthorityStatsRow>();
  for (const row of (stats ?? []) as AuthorityStatsRow[]) byAuthority.set(row.authority_id, row);

  return (authorities as { id: string; short_name: string; name_en: string; name_ur: string }[])
    .map((authority) => buildAuthorityRanking(authority, byAuthority.get(authority.id)))
    .sort((a, b) => b.score - a.score);
}
