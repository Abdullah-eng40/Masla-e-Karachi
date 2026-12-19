import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getAuthorityRankings, type RankingPeriod } from "@/lib/ranking";
import { SERVICE_UNAVAILABLE_BODY, isSupabaseNotConfigured } from "@/lib/supabase/errors";

export const runtime = "nodejs";

const VALID_PERIODS: RankingPeriod[] = ["week", "month", "year", "all"];

/**
 * GET /api/rankings?period=week|month|year|all -
 * page 8. Response is cached for a few minutes at the edge since rankings
 * don't need to be second-by-second live.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(request.url);
    const periodParam = searchParams.get("period") ?? "all";
    const period = (VALID_PERIODS as string[]).includes(periodParam) ? (periodParam as RankingPeriod) : "all";

    const rankings = await getAuthorityRankings(supabase, period);

    return NextResponse.json(
      { period, rankings },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch (err) {
    if (isSupabaseNotConfigured(err)) {
      return NextResponse.json(SERVICE_UNAVAILABLE_BODY, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    console.error("GET /api/rankings failed:", err);
    return NextResponse.json({ ok: false, error: "Could not load rankings.", code: "SERVER_ERROR" }, { status: 500 });
  }
}
