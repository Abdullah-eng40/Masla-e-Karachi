import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { SERVICE_UNAVAILABLE_BODY, isSupabaseNotConfigured } from "@/lib/supabase/errors";

export const runtime = "nodejs";

const SLUG_REGEX = /^[a-z0-9-]{1,80}$/;
const RECENT_LIMIT = 20;

const notFound = () =>
  NextResponse.json(
    { ok: false, error: "Helper not found.", code: "NOT_FOUND" },
    { status: 404, headers: { "Cache-Control": "no-store" } }
  );

/**
 * GET /api/helpers/[slug] - public profile of a verified, active helper.
 * Shows only the verified name and type, and the last 20 complaints the community confirmed this helper fixed
 * (status resolved_community). Sensitive complaints and merged duplicates are never listed.
 * An unknown, unverified or switched-off helper is a plain 404. No ids of the helper, no token, no hash.
 */
export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await context.params;
    if (typeof slug !== "string" || !SLUG_REGEX.test(slug)) return notFound();
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("helper_profiles")
      .select("id, slug, name_en, name_ur, helper_type, is_verified, is_active")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;

    const profile = data as {
      id: string;
      slug: string;
      name_en: string;
      name_ur: string;
      helper_type: string;
      is_verified: boolean;
      is_active: boolean;
    } | null;
    if (!profile || !profile.is_verified || !profile.is_active) return notFound();

    const { data: rows, error: complaintsError } = await supabase
      .from("complaints")
      .select("id, category, description, area_name, town_name, resolved_at, is_duplicate_of")
      .eq("solved_by_helper_id", profile.id)
      .eq("status", "resolved_community")
      .eq("is_sensitive", false)
      .order("resolved_at", { ascending: false })
      .limit(RECENT_LIMIT * 2);
    if (complaintsError) throw complaintsError;

    const solved = ((rows ?? []) as {
      id: string;
      category: string;
      description: string;
      area_name: string;
      town_name: string;
      resolved_at: string | null;
      is_duplicate_of?: string | null;
    }[])
      .filter((row) => !row.is_duplicate_of)
      .slice(0, RECENT_LIMIT)
      .map((row) => ({
        id: row.id,
        category: row.category,
        description: row.description,
        areaName: row.area_name,
        townName: row.town_name,
        resolvedAt: row.resolved_at,
      }));

    return NextResponse.json(
      {
        ok: true,
        helper: { slug: profile.slug, nameEn: profile.name_en, nameUr: profile.name_ur, helperType: profile.helper_type },
        solved,
      },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch (err) {
    if (isSupabaseNotConfigured(err)) {
      return NextResponse.json(SERVICE_UNAVAILABLE_BODY, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    console.error("GET /api/helpers/[slug] failed:", err);
    return NextResponse.json(
      { ok: false, error: "Could not load the helper.", code: "SERVER_ERROR" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
