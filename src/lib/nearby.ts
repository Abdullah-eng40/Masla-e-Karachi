/**
 * Duplicate detection: shared rules for "is this the same problem?".
 * The search itself runs in SQL (find_nearby_complaints, migration 0011); this file only
 * holds the numbers and turns a database row into the small, public-safe shape the form shows.
 */

/** A complaint counts as "the same spot" if it is at most this far away. */
export const NEARBY_RADIUS_M = 150;
/** Only complaints from the last N days are suggested (old ones are probably gone or fixed). */
export const NEARBY_DAYS = 60;
/** Show at most this many suggestions. */
export const NEARBY_MAX = 3;

const SNIPPET_MAX = 120;

/** Sensitive reports are never matched, suggested or counted as a duplicate candidate. */
export const NEARBY_EXCLUDED_CATEGORIES: readonly string[] = ["sensitive_activity"];

export interface NearbyComplaint {
  id: string;
  /** First part of the public description. */
  snippet: string;
  areaName: string;
  townName: string;
  /** Public photo only. Null for videos, private media and missing photos. */
  photoUrl: string | null;
  status: string;
  affectedCount: number;
  createdAt: string;
  /** Rounded to 10 m, so the exact pin of the original is not handed out by repeated queries. */
  distanceM: number;
}

/** Shape returned by the SQL function find_nearby_complaints. */
export interface NearbyRow {
  id?: unknown;
  description?: unknown;
  area_name?: unknown;
  town_name?: unknown;
  photo_url?: unknown;
  status?: unknown;
  affected_count?: unknown;
  created_at?: unknown;
  distance_m?: unknown;
  is_sensitive?: unknown;
}

function truncate(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= SNIPPET_MAX) return clean;
  return `${clean.slice(0, SNIPPET_MAX - 1).trimEnd()}\u2026`;
}

/** Returns null for a row that must not be shown (broken, or flagged sensitive). */
export function mapNearbyRow(row: NearbyRow): NearbyComplaint | null {
  if (row.is_sensitive === true) return null;
  if (typeof row.id !== "string" || typeof row.status !== "string") return null;

  const photo = typeof row.photo_url === "string" ? row.photo_url : null;
  const distance = typeof row.distance_m === "number" && Number.isFinite(row.distance_m) ? row.distance_m : 0;

  return {
    id: row.id,
    snippet: truncate(typeof row.description === "string" ? row.description : ""),
    areaName: typeof row.area_name === "string" ? row.area_name : "",
    townName: typeof row.town_name === "string" ? row.town_name : "",
    // "private:<path>" references (sensitive media) are never a usable public URL.
    photoUrl: photo && /^https?:\/\//.test(photo) ? photo : null,
    status: row.status,
    affectedCount: typeof row.affected_count === "number" ? row.affected_count : 0,
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
    distanceM: Math.round(distance / 10) * 10,
  };
}
