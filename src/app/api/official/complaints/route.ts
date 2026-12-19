import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/tracking-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { authenticateOfficer } from "@/lib/official-token";

export const runtime = "nodejs";

// Everything an officer may still have to act on. Resolved / rejected / pending_review are not shown.
const OPEN_STATUSES = ["published", "in_progress", "reopened", "citizen_fix_pending_verification"];
const MAX_ROWS = 200;

// The list is private working data of one authority: never let a browser or proxy keep a copy.
const NO_STORE = { "Cache-Control": "no-store" };

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });
}

interface AuthorityRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string;
  short_name: string;
}

/**
 * POST /api/official/complaints - Official Dashboard: the open complaints an officer can act on.
 * The officer's own access token goes in the `x-official-token` header. Each token belongs to ONE
 * authority, so the list and the authority filter only ever contain that authority's complaints.
 *
 * Every attempt counts against a per-IP limit BEFORE the token is checked, so guessing tokens is slow.
 * Sensitive complaints never expose description, photo or exact area here (a token is not
 * enough to see those). Response: { ok: true, authorities: [...], complaints: [...] }.
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const supabase = getSupabaseAdmin();
    const ipHash = hashIp(getClientIp(request.headers));

    const limit = await checkRateLimit(supabase, { key: `official-list:${ipHash}`, limit: 60, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "RATE_LIMITED", "Too many attempts. Try again later.");

    const officer = await authenticateOfficer(supabase, request.headers.get("x-official-token"));
    if (!officer) return fail(401, "UNAUTHORIZED", "Unauthorized.");

    let complaintsQuery = supabase
      .from("complaints")
      .select(
        `id, category, description, area_name, town_name, photo_url, status, resolved_by, created_at, updated_at,
         is_overdue, affected_count, is_sensitive,
         authority:authorities(id, slug, name_en, name_ur, short_name)`
      )
      .in("status", OPEN_STATUSES)
      .order("created_at", { ascending: true })
      .limit(MAX_ROWS);
    let authoritiesQuery = supabase
      .from("authorities")
      .select("id, slug, name_en, name_ur, short_name")
      .order("short_name", { ascending: true });

    // A real officer token is tied to one authority: nothing else is even read.
    if (officer.authorityId) {
      complaintsQuery = complaintsQuery.eq("authority_id", officer.authorityId);
      authoritiesQuery = authoritiesQuery.eq("id", officer.authorityId);
    }

    const [complaintsResult, authoritiesResult] = await Promise.all([complaintsQuery, authoritiesQuery]);
    if (complaintsResult.error) throw complaintsResult.error;
    if (authoritiesResult.error) throw authoritiesResult.error;

    const complaints = (complaintsResult.data ?? []).map((row) => {
      const isSensitive = Boolean(row.is_sensitive);
      const authority = (Array.isArray(row.authority) ? row.authority[0] : row.authority) as AuthorityRow | null;
      return {
        id: row.id,
        category: row.category,
        description: isSensitive ? "" : row.description,
        areaName: isSensitive ? "" : row.area_name,
        townName: row.town_name,
        photoUrl: isSensitive ? null : row.photo_url,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        isOverdue: Boolean(row.is_overdue),
        affectedCount: typeof row.affected_count === "number" ? row.affected_count : 0,
        isSensitive,
        authority: authority
          ? { slug: authority.slug, nameEn: authority.name_en, nameUr: authority.name_ur, shortName: authority.short_name }
          : null,
      };
    });

    const authorities = ((authoritiesResult.data ?? []) as AuthorityRow[]).map((a) => ({
      slug: a.slug,
      nameEn: a.name_en,
      nameUr: a.name_ur,
      shortName: a.short_name,
    }));

    return NextResponse.json({ ok: true, officer: { label: officer.label }, authorities, complaints }, { headers: NO_STORE });
  } catch (err) {
    console.error("POST /api/official/complaints failed:", err);
    return fail(500, "SERVER_ERROR", "Could not load complaints.");
  }
}
