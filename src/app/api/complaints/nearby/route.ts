import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { SERVER_CATEGORIES } from "@/app/_lib/categories";
import { KARACHI_BOUNDS } from "@/components/report/karachi";
import {
  mapNearbyRow,
  NEARBY_DAYS,
  NEARBY_EXCLUDED_CATEGORIES,
  NEARBY_MAX,
  NEARBY_RADIUS_M,
  type NearbyComplaint,
  type NearbyRow,
} from "@/lib/nearby";

export const runtime = "nodejs";

const NEARBY_LOOKUPS_PER_IP_PER_HOUR = 60;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

function ok(complaints: NearbyComplaint[]) {
  return NextResponse.json({ ok: true, complaints }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * GET /api/complaints/nearby?category=<id>&lat=<n>&lng=<n>.
 * The report form calls this after the location step to ask "is this the same problem?".
 * Returns up to 3 open, public complaints of the SAME category within 150 m from the last 60 days.
 *  - The sensitive category never gets suggestions (nothing is looked up at all).
 *  - Only public data comes back (short description, area, public photo, status, affected count).
 *  - This is a convenience, never a gate: if the lookup is unavailable the answer is an empty
 *    list, so reporting is never blocked.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const category = params.get("category") ?? "";
    const lat = Number(params.get("lat"));
    const lng = Number(params.get("lng"));

    if (!SERVER_CATEGORIES.some((c) => c.id === category)) return fail(400, "INVALID_CATEGORY", "Invalid category.");
    if (!params.get("lat") || !params.get("lng") || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return fail(400, "INVALID_LOCATION", "Invalid location.");
    }
    if (
      lat < KARACHI_BOUNDS.minLat ||
      lat > KARACHI_BOUNDS.maxLat ||
      lng < KARACHI_BOUNDS.minLng ||
      lng > KARACHI_BOUNDS.maxLng
    ) {
      return fail(400, "INVALID_LOCATION", "Location must be within Karachi.");
    }

    // Sensitive reports are never matched against others.
    if (NEARBY_EXCLUDED_CATEGORIES.includes(category)) return ok([]);

    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));
    const limit = await checkRateLimit(supabase, {
      key: `nearby:${ipHash}`,
      limit: NEARBY_LOOKUPS_PER_IP_PER_HOUR,
      windowMs: 60 * 60 * 1000,
      onError: "open", // read-only helper: a broken limiter must not block reporting
    });
    if (!limit.allowed) return fail(429, "RATE_LIMITED", "Too many lookups. Please try again later.");

    const { data, error } = await supabase.rpc("find_nearby_complaints", {
      p_category: category,
      p_lat: lat,
      p_lng: lng,
      p_radius_m: NEARBY_RADIUS_M,
      p_days: NEARBY_DAYS,
      p_limit: NEARBY_MAX,
    });
    if (error) {
      // Migration 0011 not run yet, or a temporary problem: the form just continues without suggestions.
      console.warn("find_nearby_complaints failed:", error.message);
      return ok([]);
    }

    const complaints = ((data ?? []) as NearbyRow[])
      .map(mapNearbyRow)
      .filter((c): c is NearbyComplaint => c !== null)
      .slice(0, NEARBY_MAX);
    return ok(complaints);
  } catch (err) {
    console.error("GET /api/complaints/nearby failed:", err);
    return ok([]);
  }
}
