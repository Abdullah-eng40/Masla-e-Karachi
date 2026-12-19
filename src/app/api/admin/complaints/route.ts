import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-auth";
import { hashDistance } from "@/lib/image";

export const runtime = "nodejs";

// Same list as complaints_status_check (migration 0002). Anything else is a 400.
const STATUSES = [
  "pending_review",
  "published",
  "in_progress",
  "citizen_fix_pending_verification",
  "resolved_department",
  "resolved_community",
  "reopened",
  "rejected",
] as const;

const MAX_ROWS = 200;
const HASH_LOOKBACK = 2000;
const PRIVATE_PREFIX = "private:";
// Two photos whose 64-bit fingerprints differ in at most this many bits are treated as "the same picture".
const SAME_PHOTO_MAX_DISTANCE = 2;
// A completely flat photo (one colour) gets one of these hashes whatever the colour: it says nothing.
const UNINFORMATIVE_HASHES = ["0000000000000000", "ffffffffffffffff"];

/** The queue holds private text (also of sensitive reports): browsers and proxies must never keep a copy. */
function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

type AuthorityJoin = { short_name: string | null; name_en: string | null; name_ur: string | null };

type QueueRow = {
  id: string;
  category: string;
  description: string | null;
  area_name: string | null;
  town_name: string | null;
  latitude: number;
  longitude: number;
  status: string;
  is_sensitive: boolean | null;
  created_at: string;
  photo_url: string | null;
  video_url: string | null;
  photo_hash: string | null;
  photo_gps_match: boolean | null;
  photo_ai_flag: boolean | null;
  authority: AuthorityJoin | AuthorityJoin[] | null;
};

/** A public URL, or null. "private:<path>" values (sensitive media) are never sent to the browser. */
function publicMediaUrl(value: string | null, sensitive: boolean): string | null {
  if (!value || sensitive || value.startsWith(PRIVATE_PREFIX)) return null;
  return value;
}

/**
 * GET /api/admin/complaints?status=pending_review: the moderation queue (oldest first). Admin only.
 * The moderator sees the full text (also for sensitive reports) but never a URL or storage path of
 * sensitive media; those open through /api/admin/complaints/[id]/media (60-second link + audit row).
 * photoCheck holds only hints (same picture as another complaint, GPS far from the pin, AI mark).
 * The raw photo fingerprint is never sent.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const auth = await requireAdmin(request, supabase);
    if ("response" in auth) return auth.response;

    const status = request.nextUrl.searchParams.get("status") ?? "pending_review";
    if (!(STATUSES as readonly string[]).includes(status)) {
      return reply({ ok: false, error: "Unknown status.", code: "INVALID_STATUS" }, 400);
    }

    const { data, error } = await supabase
      .from("complaints")
      .select(
        `id, category, description, area_name, town_name, latitude, longitude, status, is_sensitive, created_at,
         photo_url, video_url, photo_hash, photo_gps_match, photo_ai_flag,
         authority:authorities(short_name, name_en, name_ur)`
      )
      .eq("status", status)
      .order("created_at", { ascending: true })
      .limit(MAX_ROWS);
    if (error) throw error;
    const rows = (data ?? []) as unknown as QueueRow[];

    // Fingerprints of recent complaints, to spot a photo that was already used. A failure here only
    // removes the "reused" hint; it never stops the queue from loading.
    let known: { id: string; photo_hash: string | null }[] = [];
    try {
      const { data: hashes, error: hashError } = await supabase
        .from("complaints")
        .select("id, photo_hash")
        .order("created_at", { ascending: false })
        .limit(HASH_LOOKBACK);
      if (hashError) throw hashError;
      known = (hashes ?? []) as { id: string; photo_hash: string | null }[];
    } catch (err) {
      console.error("admin queue: photo hash lookup failed:", err instanceof Error ? err.message : err);
    }

    const complaints = rows.map((row) => {
      const sensitive = row.is_sensitive === true;
      const hash = row.photo_hash;
      const reused =
        typeof hash === "string" &&
        !UNINFORMATIVE_HASHES.includes(hash) &&
        known.some((other) => {
          if (other.id === row.id || typeof other.photo_hash !== "string") return false;
          const distance = hashDistance(hash, other.photo_hash);
          return distance !== null && distance <= SAME_PHOTO_MAX_DISTANCE;
        });
      const authority = Array.isArray(row.authority) ? (row.authority[0] ?? null) : row.authority;

      return {
        id: row.id,
        category: row.category,
        description: row.description ?? "",
        areaName: row.area_name ?? "",
        townName: row.town_name ?? "",
        latitude: row.latitude,
        longitude: row.longitude,
        status: row.status,
        isSensitive: sensitive,
        createdAt: row.created_at,
        hasPhoto: Boolean(row.photo_url),
        hasVideo: Boolean(row.video_url),
        photoUrl: publicMediaUrl(row.photo_url, sensitive),
        videoUrl: publicMediaUrl(row.video_url, sensitive),
        photoCheck: {
          reused,
          gpsMatch: typeof row.photo_gps_match === "boolean" ? row.photo_gps_match : null,
          aiFlag: row.photo_ai_flag === true,
        },
        authority: authority
          ? { shortName: authority.short_name ?? "", nameEn: authority.name_en ?? "", nameUr: authority.name_ur ?? "" }
          : null,
      };
    });

    return reply({ ok: true, complaints });
  } catch (err) {
    console.error("GET /api/admin/complaints failed:", err);
    return reply({ ok: false, error: "Could not load complaints.", code: "SERVER_ERROR" }, 500);
  }
}
