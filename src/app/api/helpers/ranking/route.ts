import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { RankingPeriod } from "@/lib/ranking";
import { fetchHelperRanking, type HelperTypeFilter } from "@/lib/helper-ranking";
import { SERVICE_UNAVAILABLE_BODY, isSupabaseNotConfigured } from "@/lib/supabase/errors";

export const runtime = "nodejs";

const VALID_PERIODS: RankingPeriod[] = ["week", "month", "year", "all"];
const VALID_TYPES: HelperTypeFilter[] = ["all", "individual", "ngo", "party"];

/**
 * GET /api/helpers/ranking?period=week|month|year|all&type=all|individual|ngo|party
 * Public. This is the HELPERS ranking, not the authority ranking (/api/rankings).
 * Only public fields leave the server: name, type, slug, solved, rejected, score.
 * No ids, no token, no hash, no claim counts. Cached for a few minutes at the edge.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(request.url);
    const periodParam = searchParams.get("period") ?? "all";
    const typeParam = searchParams.get("type") ?? "all";
    const period = (VALID_PERIODS as string[]).includes(periodParam) ? (periodParam as RankingPeriod) : "all";
    const type = (VALID_TYPES as string[]).includes(typeParam) ? (typeParam as HelperTypeFilter) : "all";

    const ranking = await fetchHelperRanking(supabase, period, type);

    return NextResponse.json(
      {
        period,
        type,
        helpers: ranking.map((h) => ({
          slug: h.slug,
          nameEn: h.nameEn,
          nameUr: h.nameUr,
          helperType: h.helperType,
          solvedCount: h.solvedCount,
          rejectedCount: h.rejectedCount,
          score: h.score,
        })),
      },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch (err) {
    if (isSupabaseNotConfigured(err)) {
      return NextResponse.json(SERVICE_UNAVAILABLE_BODY, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    console.error("GET /api/helpers/ranking failed:", err);
    return NextResponse.json(
      { ok: false, error: "Could not load the helpers ranking.", code: "SERVER_ERROR" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
