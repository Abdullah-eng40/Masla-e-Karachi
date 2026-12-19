import type { CategoryId } from "@/components/report/CategoryStep";
import type { ActiveClaim, Authority, ComplaintStatus, HelperSummary, ResolvedBy } from "@/components/complaint/types";

/**
 * Shapes raw Supabase rows into the exact `Complaint` / `ComplaintSummary` /
 * `Authority` shapes already defined in src/components/complaint/types.ts,
 * so every API response is ready to hand straight to those components
 * without any camelCase/snake_case translation on the frontend side.
 */

export interface ComplaintAuthorityRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string;
  short_name: string;
}

export interface ComplaintRow {
  id: string;
  category: string;
  description?: string;
  area_name: string;
  town_name: string;
  latitude: number;
  longitude: number;
  photo_url: string | null;
  video_url?: string | null;
  after_photo_url?: string | null;
  status: string;
  resolved_by: string | null;
  created_at: string;
  updated_at?: string;
  is_duplicate_of?: string | null;
  affected_count?: number | null;
  is_sensitive?: boolean | null;
  authority: ComplaintAuthorityRow | null;
}

/** Helper info of one complaint, already reduced to public fields (see lib/helper-public.ts). */
export interface HelperInfo {
  solvedBy?: HelperSummary | null;
  activeClaim?: ActiveClaim | null;
}

// A "working on it" banner makes sense only while the problem is open or its fix is being checked.
const CLAIM_STATUSES = ["published", "in_progress", "reopened", "citizen_fix_pending_verification"];

const FALLBACK_AUTHORITY: Authority = {
  id: "unassigned",
  slug: "unassigned",
  nameEn: "Not yet assigned",
  nameUr: "ابھی مقرر نہیں",
  shortName: "—",
};

function mapAuthority(row: ComplaintAuthorityRow | null): Authority {
  if (!row) return FALLBACK_AUTHORITY;
  return { id: row.id, slug: row.slug, nameEn: row.name_en, nameUr: row.name_ur, shortName: row.short_name };
}

export interface VoteCounts {
  yes: number;
  no: number;
  userVote?: "yes" | "no" | null;
}

/** Full shape for the Complaint Detail page - mirrors the `Complaint` interface. */
export function mapComplaintRow(row: ComplaintRow, votes: VoteCounts = { yes: 0, no: 0 }, helpers: HelperInfo = {}) {
  // Privacy + credit rules in ONE place: nothing on a sensitive complaint; the credit only once the community
  // confirmed the fix (resolved_community); the banner only while a claim can be running.
  const solvedBy = !row.is_sensitive && row.status === "resolved_community" ? (helpers.solvedBy ?? null) : null;
  const activeClaim = !row.is_sensitive && CLAIM_STATUSES.includes(row.status) ? (helpers.activeClaim ?? null) : null;
  return {
    id: row.id,
    category: row.category as CategoryId,
    description: row.description ?? "",
    areaName: row.area_name,
    townName: row.town_name,
    latitude: row.latitude,
    longitude: row.longitude,
    authority: mapAuthority(row.authority),
    photoUrl: row.photo_url ?? "",
    videoUrl: row.video_url ?? null,
    afterPhotoUrl: row.after_photo_url ?? null,
    status: row.status as ComplaintStatus,
    resolvedBy: (row.resolved_by as ResolvedBy) ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    votes,
    affectedCount: typeof row.affected_count === "number" ? row.affected_count : undefined,
    isDuplicateOf: row.is_duplicate_of ?? null,
    solvedBy,
    activeClaim,
  };
}

/** Lighter shape for Feed / Map / Rankings cards - mirrors `ComplaintSummary`. */
export function mapComplaintSummaryRow(row: ComplaintRow) {
  return {
    id: row.id,
    category: row.category as CategoryId,
    areaName: row.area_name,
    photoUrl: row.photo_url ?? "",
    status: row.status as ComplaintStatus,
    resolvedBy: (row.resolved_by as ResolvedBy) ?? null,
    createdAt: row.created_at,
    authority: mapAuthority(row.authority),
    affectedCount: typeof row.affected_count === "number" ? row.affected_count : undefined,
  };
}
