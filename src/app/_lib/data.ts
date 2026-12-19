import { getSupabaseAdmin } from "@/lib/supabase/server";
import {
  mapComplaintRow,
  mapComplaintSummaryRow,
  type ComplaintRow,
} from "@/lib/complaint-mapper";
import { getVoteState } from "@/lib/voting";
import { loadComplaintHelperInfo, loadHelperSummaries } from "@/lib/helper-public";
import { fetchHelperRanking, type HelperRanking, type HelperTypeFilter } from "@/lib/helper-ranking";
import { getAuthorityRankings, type AuthorityRanking, type RankingPeriod } from "@/lib/ranking";
import type { Complaint, ComplaintSummary, HelperSummary } from "@/components/complaint/types";

/**
 * Server-side data layer for the pages in src/app/[locale]/**.
 * Every function is defensive: if Supabase is not configured yet (missing env
 * vars / tables) or does not answer within QUERY_TIMEOUT_MS (after one retry),
 * it logs the problem and returns an empty result, so pages still render an
 * "empty" state instead of crashing or hanging the whole site.
 */

export const PUBLIC_STATUSES = [
  "published",
  "in_progress",
  "citizen_fix_pending_verification",
  "resolved_department",
  "resolved_community",
  "reopened",
];

const SUMMARY_SELECT =
  "id, category, area_name, photo_url, status, resolved_by, created_at, is_overdue, affected_count, is_sensitive, authority:authorities(id, slug, name_en, name_ur, short_name)";

export interface AuthorityInfo {
  id: string;
  slug: string;
  nameEn: string;
  nameUr: string;
  shortName: string;
  categories: string[];
}

export interface MapPoint {
  id: string;
  category: string;
  areaName: string;
  status: string;
  latitude: number;
  longitude: number;
  authorityShortName: string;
}

export interface ListOptions {
  category?: string;
  status?: string;
  town?: string;
  /** Exact area OR town name (whole value, not a fuzzy match). Sensitive reports are never returned for it. */
  area?: string;
  authorityId?: string;
  /** Free-text search over area, town and description. Sensitive reports are never searchable. */
  search?: string;
  sort?: "newest" | "affected" | "overdue";
  /** Page size (1-100, default 24). */
  limit?: number;
  /** 1-based page number. */
  page?: number;
}

export interface ComplaintPage {
  items: ComplaintSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** True only when the database failed or timed out (an empty result is NOT "unavailable"). */
  unavailable: boolean;
}

/**
 * ONE timeout policy for page data (reads only):
 * - every attempt may take QUERY_TIMEOUT_MS;
 * - a timeout or network error gets exactly one more attempt after RETRY_PAUSE_MS;
 * - worst case a page waits 2 x 4000 + 400 = 8400 ms, then shows the "unavailable" state.
 * The real HTTP abort in src/lib/supabase/server.ts (8000 ms) must stay >= QUERY_TIMEOUT_MS:
 * this race gives up on a slow attempt first, and the abort is only the safety net that
 * stops an abandoned request from hanging forever. A test keeps the two numbers in order.
 */
export const QUERY_TIMEOUT_MS = 4000;
export const RETRY_PAUSE_MS = 400;
const MAX_READ_ATTEMPTS = 2;
const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE = 500;

let warnedNotConfigured = false;

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  return typeof err === "string" ? err : JSON.stringify(err);
}

/**
 * True only for "the database did not answer" problems (timeout, dropped or refused connection, DNS).
 * Validation, permission and missing-table errors are NOT transient: retrying them can never help.
 */
function isTransientDbError(err: unknown): boolean {
  const name = typeof err === "object" && err !== null ? String((err as { name?: unknown }).name ?? "") : "";
  if (name === "TimeoutError" || name === "AbortError") return true;
  return /timed out|timeout|fetch failed|network|socket hang up|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|UND_ERR/i.test(
    errorMessage(err)
  );
}

function logError(scope: string, err: unknown) {
  const message = errorMessage(err);
  // Missing .env.local is a setup step, not a crash: warn once instead of a red error on every page.
  if (message.startsWith("Supabase is not configured")) {
    if (!warnedNotConfigured) {
      warnedNotConfigured = true;
      console.warn(`[data] ${message} Pages show the empty state until it is set.`);
    }
    return;
  }
  // A connection problem is usually temporary or a setup issue: console.warn (no red dev overlay) with a hint.
  if (isTransientDbError(err)) {
    console.warn(
      `[data:${scope}]`,
      `Database did not answer (${message}) after ${MAX_READ_ATTEMPTS} tries. Check that the Supabase project is not paused and that NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are correct.`
    );
    return;
  }
  // Anything else is unexpected (bad query, permission, bug): keep it loud.
  console.error(`[data:${scope}]`, message);
}

/** Rejects if `work` takes longer than `ms`. */
function withTimeout<T>(work: PromiseLike<T>, ms: number = QUERY_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    Promise.resolve(work).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs a READ with the timeout policy above: one extra attempt, but only after a timeout or network error.
 * Never use this for writes (a retried write could be applied twice).
 */
async function readWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_READ_ATTEMPTS; attempt++) {
    try {
      return await withTimeout(fn());
    } catch (err) {
      lastError = err;
      if (!isTransientDbError(err) || attempt === MAX_READ_ATTEMPTS) break;
      await sleep(RETRY_PAUSE_MS);
    }
  }
  throw lastError;
}

/**
 * Runs `fn` (with timeout + one retry for connection problems); on ANY final failure logs it with the scope
 * (console.warn for connection problems, console.error for anything unexpected) and returns `fallback`.
 * Functions whose pages must not show fake "zero" data put an `unavailable: true` marker in their fallback.
 */
async function safely<T>(scope: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await readWithRetry(fn);
  } catch (err) {
    logError(scope, err);
    return fallback;
  }
}

/** Result of a page-data call that must tell "database failed" apart from "nothing there". */
export interface DataResult<T> {
  data: T;
  /** True only when the database failed or timed out. An empty result is NOT "unavailable". */
  unavailable: boolean;
}

/** Like safely(), but reports the failure in `unavailable` so the page can say so. */
async function safelyResult<T>(scope: string, empty: T, fn: () => Promise<T>): Promise<DataResult<T>> {
  try {
    return { data: await readWithRetry(fn), unavailable: false };
  } catch (err) {
    logError(scope, err);
    return { data: empty, unavailable: true };
  }
}

/** Removes characters that have a special meaning inside a PostgREST ilike / or() filter. */
function escapeLike(value: string): string {
  return value.replace(/[%_,()"\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Makes a value safe to put inside a quoted PostgREST or() filter: eq."value". */
function quoteFilterValue(value: string): string {
  return `"${value.replace(/["\\]/g, " ").trim().slice(0, 80)}"`;
}

function toSummary(row: ComplaintRow & { is_sensitive?: boolean }): ComplaintSummary {
  const summary = mapComplaintSummaryRow(row);
  // Sensitive reports never expose the photo or the place publicly (same rule as the detail page).
  if (row.is_sensitive) {
    summary.photoUrl = "";
    summary.areaName = "";
  }
  return summary;
}

export interface HomeStats {
  reported: number;
  resolved: number;
  /** True only when the database failed or timed out. */
  unavailable: boolean;
}

export async function getHomeStats(): Promise<HomeStats> {
  // On failure the zeros are placeholders only: pages must check `unavailable` and not show them as real numbers.
  return safely<HomeStats>("getHomeStats", { reported: 0, resolved: 0, unavailable: true }, async () => {
    const supabase = getSupabaseAdmin();
    // Both counters run at the same time (one wait, not two in a row).
    const [reported, resolved] = await Promise.all([
      supabase.from("complaints").select("id", { count: "exact", head: true }).in("status", PUBLIC_STATUSES),
      supabase
        .from("complaints")
        .select("id", { count: "exact", head: true })
        .in("status", ["resolved_department", "resolved_community"]),
    ]);
    if (reported.error) throw reported.error;
    if (resolved.error) throw resolved.error;
    return { reported: reported.count ?? 0, resolved: resolved.count ?? 0, unavailable: false };
  });
}

/** One page of public complaints + the total number of matches (for "Page 2 of 5"). */
export async function getComplaintPage(options: ListOptions = {}): Promise<ComplaintPage> {
  const pageSize = Math.min(Math.max(options.limit ?? DEFAULT_PAGE_SIZE, 1), 100);
  const page = Math.min(Math.max(Math.floor(options.page ?? 1), 1), MAX_PAGE);
  const empty: ComplaintPage = { items: [], total: 0, page, pageSize, totalPages: 0, unavailable: false };
  const failed: ComplaintPage = { ...empty, unavailable: true };

  return safely("getComplaintPage", failed, async () => {
    const supabase = getSupabaseAdmin();
    const from = (page - 1) * pageSize;

    let query = supabase
      .from("complaints")
      .select(SUMMARY_SELECT, { count: "exact" })
      .in("status", options.status && PUBLIC_STATUSES.includes(options.status) ? [options.status] : PUBLIC_STATUSES);

    if (options.category) query = query.eq("category", options.category);
    if (options.town) query = query.eq("town_name", options.town);
    if (options.authorityId) query = query.eq("authority_id", options.authorityId);

    if (options.area) {
      const value = quoteFilterValue(options.area);
      query = query.eq("is_sensitive", false).or(`area_name.eq.${value},town_name.eq.${value}`);
    }
    if (options.search) {
      const like = escapeLike(options.search);
      if (like) {
        query = query
          .eq("is_sensitive", false)
          .or(`area_name.ilike.%${like}%,town_name.ilike.%${like}%,description.ilike.%${like}%`);
      }
    }

    // "Most affected": highest count first; ties go to the newest complaint (otherwise the order of equal counts is arbitrary).
    if (options.sort === "affected")
      query = query.order("affected_count", { ascending: false }).order("created_at", { ascending: false });
    else if (options.sort === "overdue")
      query = query.order("is_overdue", { ascending: false }).order("created_at", { ascending: false });
    else query = query.order("created_at", { ascending: false });
    // Tie-breaker: without it, rows with equal sort values can repeat or vanish between pages.
    query = query.order("id", { ascending: false }).range(from, from + pageSize - 1);

    const { data, error, count } = await query;
    if (error) {
      // PGRST103 = the requested page is past the last one. That is an empty page, not a failure.
      if ((error as { code?: string }).code === "PGRST103") return empty;
      throw error;
    }
    const total = count ?? 0;
    const items = ((data ?? []) as unknown as (ComplaintRow & { is_sensitive?: boolean })[]).map(toSummary);
    return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize), unavailable: false };
  });
}

/** First page only, as a plain array (home page, authority page). */
export async function getComplaintList(options: ListOptions = {}): Promise<ComplaintSummary[]> {
  return (await getComplaintPage({ ...options, page: 1 })).items;
}

/** Map pins plus an `unavailable` flag (used by the map page). */
export async function getMapPointsResult(limit = 500): Promise<DataResult<MapPoint[]>> {
  return safelyResult<MapPoint[]>("getMapPoints", [], async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("complaints")
      .select("id, category, area_name, status, latitude, longitude, is_sensitive, authority:authorities(short_name)")
      .in("status", PUBLIC_STATUSES)
      .eq("is_sensitive", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;

    type Row = {
      id: string;
      category: string;
      area_name: string;
      status: string;
      latitude: number;
      longitude: number;
      authority: { short_name: string } | { short_name: string }[] | null;
    };
    return ((data ?? []) as unknown as Row[]).map((row) => {
      const authority = Array.isArray(row.authority) ? row.authority[0] : row.authority;
      return {
        id: row.id,
        category: row.category,
        areaName: row.area_name,
        status: row.status,
        latitude: row.latitude,
        longitude: row.longitude,
        authorityShortName: authority?.short_name ?? "-",
      };
    });
  });
}

export async function getMapPoints(limit = 500): Promise<MapPoint[]> {
  return (await getMapPointsResult(limit)).data;
}

/**
 * Full complaint for the detail page. Same rules as GET /api/complaints/[id].
 * `voterHash` (optional) is the visitor's voter hash; with it the result also carries
 * the visitor's own vote of the current round. Without it, userVote is null.
 */
export async function getComplaintById(id: string, voterHash: string | null = null): Promise<Complaint | null> {
  // Guard against non-uuid ids so Postgres does not throw an "invalid input syntax" error.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;

  return safely<Complaint | null>("getComplaintById", null, async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("complaints")
      .select(
        `id, category, description, area_name, town_name, latitude, longitude, photo_url, video_url,
         after_photo_url, status, resolved_by, created_at, updated_at, is_duplicate_of, is_sensitive,
         verification_round, affected_count, solved_by_helper_id,
         authority:authorities(id, slug, name_en, name_ur, short_name)`
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;

    const row = data as unknown as ComplaintRow & {
      is_sensitive: boolean;
      verification_round: number | null;
      solved_by_helper_id?: string | null;
    };
    if (!PUBLIC_STATUSES.includes(row.status)) return null;

    // Only votes of the CURRENT verification round count (same as GET /api/complaints/[id]).
    const state = await getVoteState(supabase, row.id, row.verification_round ?? 0, voterHash);

    // Sensitive reports never expose description, media or place publicly
    // (same rule as GET /api/complaints/[id]).
    if (row.is_sensitive) {
      row.description = "";
      row.latitude = 0;
      row.longitude = 0;
      row.photo_url = null;
      row.video_url = null;
      row.after_photo_url = null;
      row.area_name = "Location withheld";
    }

    // Helper credit / "working on it" banner (null for sensitive complaints; never breaks the page).
    const helperInfo = await loadComplaintHelperInfo(supabase, row);
    return mapComplaintRow(row, { yes: state.yes, no: state.no, userVote: state.userVote }, helperInfo);
  });
}

interface AuthorityRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string;
  short_name: string;
  categories: string[] | null;
}

function mapAuthorityRow(row: AuthorityRow): AuthorityInfo {
  return {
    id: row.id,
    slug: row.slug,
    nameEn: row.name_en,
    nameUr: row.name_ur,
    shortName: row.short_name,
    categories: row.categories ?? [],
  };
}

export async function getAuthoritiesResult(): Promise<DataResult<AuthorityInfo[]>> {
  return safelyResult<AuthorityInfo[]>("getAuthorities", [], async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("authorities")
      .select("id, slug, name_en, name_ur, short_name, categories")
      .order("short_name", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as AuthorityRow[]).map(mapAuthorityRow);
  });
}

export async function getAuthorities(): Promise<AuthorityInfo[]> {
  return (await getAuthoritiesResult()).data;
}

/** `data` is null when the slug does not exist; `unavailable` is true when the database failed. */
export async function getAuthorityBySlugResult(slug: string): Promise<DataResult<AuthorityInfo | null>> {
  return safelyResult<AuthorityInfo | null>("getAuthorityBySlug", null, async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("authorities")
      .select("id, slug, name_en, name_ur, short_name, categories")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    return data ? mapAuthorityRow(data as AuthorityRow) : null;
  });
}

export async function getAuthorityBySlug(slug: string): Promise<AuthorityInfo | null> {
  return (await getAuthorityBySlugResult(slug)).data;
}

export async function getRankingsResult(period: RankingPeriod): Promise<DataResult<AuthorityRanking[]>> {
  return safelyResult<AuthorityRanking[]>("getRankings", [], () => getAuthorityRankings(getSupabaseAdmin(), period));
}

export async function getRankings(period: RankingPeriod): Promise<AuthorityRanking[]> {
  return (await getRankingsResult(period)).data;
}

export interface SuccessStory {
  id: string;
  category: string;
  areaName: string;
  photoUrl: string; // "" for video-only reports
  videoUrl: string | null;
  afterPhotoUrl: string;
  resolvedBy: string | null;
  authorityShortName: string;
  createdAt: string;
  resolvedAt: string | null;
  /** The helper who fixed it (only when the community confirmed it), else null. */
  solvedBy: HelperSummary | null;
}

export async function getSuccessStoriesResult(limit = 24): Promise<DataResult<SuccessStory[]>> {
  return safelyResult<SuccessStory[]>("getSuccessStories", [], async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("complaints")
      .select(
        "id, category, area_name, photo_url, video_url, after_photo_url, status, solved_by_helper_id, resolved_by, created_at, resolved_at, is_sensitive, authority:authorities(short_name)"
      )
      .in("status", ["resolved_department", "resolved_community"])
      .eq("is_sensitive", false)
      .not("after_photo_url", "is", null)
      .or("photo_url.not.is.null,video_url.not.is.null") // a photo OR a video as the "before"
      .order("resolved_at", { ascending: false, nullsFirst: false })
      .limit(limit);
    if (error) throw error;

    type Row = {
      id: string;
      category: string;
      area_name: string;
      photo_url: string | null;
      video_url: string | null;
      after_photo_url: string;
      resolved_by: string | null;
      created_at: string;
      resolved_at: string | null;
      status: string;
      solved_by_helper_id: string | null;
      authority: { short_name: string } | { short_name: string }[] | null;
    };
    const rows = (data ?? []) as unknown as Row[];

    // Helper names for the credit line: only for community-confirmed fixes, one lookup for all stories.
    // A problem here only means "no helper name"; the stories themselves still load.
    let helpers = new Map<string, HelperSummary>();
    try {
      const ids = rows
        .filter((r) => r.status === "resolved_community" && r.solved_by_helper_id)
        .map((r) => r.solved_by_helper_id as string);
      helpers = await loadHelperSummaries(supabase, ids);
    } catch (err) {
      logError("getSuccessStories:helpers", err);
    }

    return rows.map((row) => {
      const authority = Array.isArray(row.authority) ? row.authority[0] : row.authority;
      return {
        id: row.id,
        category: row.category,
        areaName: row.area_name,
        photoUrl: row.photo_url ?? "",
        videoUrl: row.video_url,
        afterPhotoUrl: row.after_photo_url,
        resolvedBy: row.resolved_by,
        authorityShortName: authority?.short_name ?? "-",
        createdAt: row.created_at,
        resolvedAt: row.resolved_at,
        solvedBy:
          row.status === "resolved_community" && row.solved_by_helper_id ? (helpers.get(row.solved_by_helper_id) ?? null) : null,
      };
    });
  });
}

export async function getSuccessStories(limit = 24): Promise<SuccessStory[]> {
  return (await getSuccessStoriesResult(limit)).data;
}

/** Helpers ranking (a separate list from the authority ranking). `unavailable` is true when the database failed. */
export async function getHelperRankingResult(
  period: RankingPeriod,
  type: HelperTypeFilter = "all"
): Promise<DataResult<HelperRanking[]>> {
  return safelyResult<HelperRanking[]>("getHelperRanking", [], () => fetchHelperRanking(getSupabaseAdmin(), period, type));
}

export interface HelperSolvedComplaint {
  id: string;
  category: string;
  description: string;
  areaName: string;
  townName: string;
  resolvedAt: string | null;
}

export interface HelperProfile {
  helper: HelperSummary;
  /** The last 20 complaints the community confirmed this helper fixed (never sensitive, never merged duplicates). */
  solved: HelperSolvedComplaint[];
  solvedCount: number;
  rejectedCount: number;
}

const HELPER_PROFILE_RECENT = 20;

/**
 * Public profile page data. `data` is null for an unknown, unverified or switched-off helper (a plain "not found");
 * `unavailable` is true when the database failed. Same rules as GET /api/helpers/[slug]. No ids, tokens, phone or e-mail.
 */
export async function getHelperProfileResult(slug: string): Promise<DataResult<HelperProfile | null>> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return { data: null, unavailable: false };
  return safelyResult<HelperProfile | null>("getHelperProfile", null, async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("helper_profiles")
      .select("id, slug, name_en, name_ur, helper_type, is_verified, is_active")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    const profile = data as { id: string; is_active: boolean } | null;
    if (!profile || !profile.is_active) return null;

    const helper = (await loadHelperSummaries(supabase, [profile.id])).get(profile.id);
    if (!helper) return null; // not verified

    const { data: rows, error: complaintsError } = await supabase
      .from("complaints")
      .select("id, category, description, area_name, town_name, resolved_at, is_duplicate_of")
      .eq("solved_by_helper_id", profile.id)
      .eq("status", "resolved_community")
      .eq("is_sensitive", false)
      .order("resolved_at", { ascending: false })
      .limit(HELPER_PROFILE_RECENT * 2);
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
      .slice(0, HELPER_PROFILE_RECENT)
      .map((row) => ({
        id: row.id,
        category: row.category,
        description: row.description,
        areaName: row.area_name,
        townName: row.town_name,
        resolvedAt: row.resolved_at,
      }));

    // Same counts (and same rules: no sensitive, no duplicates) as the ranking.
    const ranking = (await fetchHelperRanking(supabase, "all", "all")).find((r) => r.slug === helper.slug);
    return { helper, solved, solvedCount: ranking?.solvedCount ?? 0, rejectedCount: ranking?.rejectedCount ?? 0 };
  });
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Popular areas for the "Browse by area" strip on the home page. */
export async function getTopAreas(limit = 8): Promise<{ name: string; count: number }[]> {
  return safely("getTopAreas", [], async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("complaints")
      .select("area_name")
      .in("status", PUBLIC_STATUSES)
      .eq("is_sensitive", false)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;

    const counts = new Map<string, number>();
    for (const row of (data ?? []) as { area_name: string }[]) {
      if (!row.area_name || row.area_name === "Karachi") continue;
      counts.set(row.area_name, (counts.get(row.area_name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, count]) => ({ name, count }));
  });
}

/** Statuses that count as "still open" on the area scoreboard (not resolved by anyone yet). */
const OPEN_STATUSES = ["published", "in_progress", "citizen_fix_pending_verification", "reopened"];
const RESOLVED_STATUSES = ["resolved_department", "resolved_community"];

export interface AreaScoreboard {
  /** Public, non-sensitive complaints not yet resolved. */
  open: number;
  /** Resolved by the department or the community. */
  resolved: number;
  /** Open AND flagged overdue (same meaning as in the authority ranking). */
  overdue: number;
  /** Age in whole days of the oldest open complaint, or null when nothing is open. */
  oldestOpenDays: number | null;
}

/** Whole days between an ISO date and `now` (never negative). Null for a missing or invalid date. */
export function daysSince(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now - then) / 86_400_000));
}

/**
 * Exact numbers for the area page scoreboard: open | resolved | oldest open (days) | overdue.
 * Same area match as getComplaintPage (area_name or town_name). Sensitive complaints are never counted,
 * and only public statuses are used, so unapproved or hidden complaints are not included either.
 */
export async function getAreaScoreboardResult(area: string): Promise<DataResult<AreaScoreboard>> {
  const empty: AreaScoreboard = { open: 0, resolved: 0, overdue: 0, oldestOpenDays: null };
  return safelyResult("getAreaScoreboard", empty, async () => {
    const supabase = getSupabaseAdmin();
    const value = quoteFilterValue(area);
    const scoped = (columns: string, head: boolean, statuses: string[]) =>
      supabase
        .from("complaints")
        .select(columns, head ? { count: "exact", head: true } : undefined)
        .in("status", statuses.filter((s) => PUBLIC_STATUSES.includes(s)))
        .eq("is_sensitive", false)
        .or(`area_name.eq.${value},town_name.eq.${value}`);

    const [open, resolved, overdue, oldest] = await Promise.all([
      scoped("id", true, OPEN_STATUSES),
      scoped("id", true, RESOLVED_STATUSES),
      scoped("id", true, OPEN_STATUSES).eq("is_overdue", true),
      scoped("created_at", false, OPEN_STATUSES).order("created_at", { ascending: true }).limit(1),
    ]);
    for (const r of [open, resolved, overdue, oldest]) if (r.error) throw r.error;

    const oldestRow = ((oldest.data ?? []) as unknown as { created_at: string }[])[0];
    return {
      open: open.count ?? 0,
      resolved: resolved.count ?? 0,
      overdue: overdue.count ?? 0,
      oldestOpenDays: daysSince(oldestRow?.created_at),
    };
  });
}

/** Public, non-sensitive complaint ids for sitemap.xml (newest first). */
export async function getSitemapComplaints(limit = 1000): Promise<{ id: string; updatedAt: string }[]> {
  return safely("getSitemapComplaints", [], async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("complaints")
      .select("id, updated_at")
      .in("status", PUBLIC_STATUSES)
      .eq("is_sensitive", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as { id: string; updated_at: string }[]).map((row) => ({
      id: row.id,
      updatedAt: row.updated_at,
    }));
  });
}
