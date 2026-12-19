import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import type { ReactNode } from "react";
import { ComplaintCard } from "@/components/complaint";
import { STATUS_META, type ComplaintStatus } from "@/components/complaint/types";
import { CountUp, Reveal } from "@/components/motion";
import { CategoryIcon, Icon, cn, type IconName } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../../../_lib/categories";
import {
  getAreaScoreboardResult,
  getComplaintPage,
  getMapPointsResult,
  getTopAreas,
  PUBLIC_STATUSES,
  type AreaScoreboard,
  type ComplaintPage,
  type DataResult,
  type MapPoint,
} from "../../../_lib/data";
import { formatNumber, toAppLocale } from "../../../_lib/format";
import { buildPageMetadata } from "../../../_lib/seo";
import EmptyState from "../../../_components/EmptyState";
import FilterChips from "../../../_components/FilterChips";
import LinkButton from "../../../_components/LinkButton";
import PageContainer from "../../../_components/PageContainer";
import PageHero from "../../../_components/PageHero";
import Pagination from "../../../_components/Pagination";
import ServiceUnavailable from "../../../_components/ServiceUnavailable";
import SortTabs from "../../feed/SortTabs";
import AreaMiniMap from "./AreaMiniMap";

// The page reads `searchParams` (filters, sort, page), so Next.js 16 renders it per request and a route-level
// `revalidate` would do nothing. So the PAGE stays dynamic and the DATA is cached with unstable_cache (2 minutes,
// shared by all visitors). Everything below comes from data.ts functions that already leave out sensitive reports
// (an `area` filter always adds is_sensitive = false) and use only public statuses, so nothing private is cached.
//
// Failures are never stored: a cached function throws when the database failed, and unstable_cache stores nothing
// for a throw, so the next visit asks the database again (an outage cannot outlive the real outage).
// Empty answers are not stored either. The area comes straight from the URL, so caching "nothing here" would let
// anybody fill the cache with made-up area names; only areas and pages that really have reports are stored.
const DATA_REVALIDATE_SECONDS = 120;
const NOT_STORED_EMPTY = "not stored: empty";
const NOT_STORED_FAILED = "not stored: database unavailable";
const LIST_PAGE_SIZE = 24; // same defaults as data.ts, used only to rebuild an "empty" answer
const SAMPLE_SIZE = 100;
const MAX_LIST_PAGE = 500;

const EMPTY_SCOREBOARD: AreaScoreboard = { open: 0, resolved: 0, overdue: 0, oldestOpenDays: null };

function emptyPage(page: number, pageSize: number): ComplaintPage {
  return { items: [], total: 0, page: Math.min(page, MAX_LIST_PAGE), pageSize, totalPages: 0, unavailable: false };
}

/** Runs a cached read; "empty" and "failed" throws become the matching safe answer. */
async function readCached<T>(read: () => Promise<T>, empty: T, failed: T): Promise<T> {
  try {
    return await read();
  } catch (err) {
    return err instanceof Error && err.message === NOT_STORED_EMPTY ? empty : failed;
  }
}

const cachedScoreboard = unstable_cache(
  async (area: string) => {
    const result = await getAreaScoreboardResult(area);
    if (result.unavailable) throw new Error(NOT_STORED_FAILED);
    if (result.data.open + result.data.resolved === 0) throw new Error(NOT_STORED_EMPTY);
    return result.data;
  },
  ["area-page-scoreboard"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

const cachedAreaPage = unstable_cache(
  async (area: string, category: string | undefined, status: string | undefined, sort: string, page: number, limit: number) => {
    const result = await getComplaintPage({ area, category, status, sort: sort as Sort, page, limit });
    if (result.unavailable) throw new Error(NOT_STORED_FAILED);
    if (result.total === 0) throw new Error(NOT_STORED_EMPTY);
    return result;
  },
  ["area-page-complaints"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

const cachedTopAreas = unstable_cache(
  async () => {
    const areas = await getTopAreas(9);
    // getTopAreas has no "unavailable" marker: an empty list may be a failure, so it is not stored.
    if (areas.length === 0) throw new Error(NOT_STORED_EMPTY);
    return areas;
  },
  ["area-page-top-areas"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

// The same 500 map pins are read for every area, so they are cached once for all area pages.
const cachedMapPoints = unstable_cache(
  async () => {
    const result = await getMapPointsResult();
    if (result.unavailable) throw new Error(NOT_STORED_FAILED);
    return result.data;
  },
  ["area-page-map-points"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

const loadScoreboard = (area: string): Promise<DataResult<AreaScoreboard>> =>
  readCached<DataResult<AreaScoreboard>>(
    async () => ({ data: await cachedScoreboard(area), unavailable: false }),
    { data: EMPTY_SCOREBOARD, unavailable: false },
    { data: EMPTY_SCOREBOARD, unavailable: true }
  );

const loadAreaPage = (
  area: string,
  filters: { category?: string; status?: string; sort: string; page: number },
  limit: number
): Promise<ComplaintPage> =>
  readCached(
    () => cachedAreaPage(area, filters.category, filters.status, filters.sort, filters.page, limit),
    emptyPage(filters.page, limit),
    { ...emptyPage(filters.page, limit), unavailable: true }
  );

const loadTopAreas = () => readCached(() => cachedTopAreas(), [], []);

const loadMapPoints = (): Promise<DataResult<MapPoint[]>> =>
  readCached<DataResult<MapPoint[]>>(
    async () => ({ data: await cachedMapPoints(), unavailable: false }),
    { data: [], unavailable: true },
    { data: [], unavailable: true }
  );

interface AreaPageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ category?: string; status?: string; sort?: string; page?: string }>;
}

const SORTS = ["newest", "affected", "overdue"] as const;
type Sort = (typeof SORTS)[number];

/** The slug is the URL-encoded area name exactly as stored (e.g. /en/areas/Gulshan-e-Iqbal). */
function areaFromSlug(slug: string): string {
  try {
    return decodeURIComponent(slug).trim();
  } catch {
    return slug.trim();
  }
}

/**
 * Title and description use the exact public numbers (open + resolved = every public, non-sensitive report of the area).
 * An area with no public reports, or a database that does not answer, is noindex,follow so thin pages stay out of search.
 */
export async function generateMetadata({ params }: { params: AreaPageProps["params"] }): Promise<Metadata> {
  const { locale, slug } = await params;
  const a = getMessages(locale).areas;
  const loc = toAppLocale(locale);
  const area = areaFromSlug(slug);
  const { data: scoreboard, unavailable } = await loadScoreboard(area);
  const total = scoreboard.open + scoreboard.resolved;

  const description = unavailable
    ? formatMessage(a.subtitle, { area })
    : total > 0
      ? formatMessage(a.metaDesc, {
          area,
          total: formatNumber(total, loc),
          resolved: formatNumber(scoreboard.resolved, loc),
          open: formatNumber(scoreboard.open, loc),
        })
      : formatMessage(a.metaDescEmpty, { area });

  const metadata = buildPageMetadata({
    locale: loc,
    path: `/areas/${encodeURIComponent(area)}`,
    title: formatMessage(a.metaTitle, { area }),
    description,
  });
  return unavailable || total === 0 ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

function StatTile({ icon, label, value, tone = "neutral" }: { icon: IconName; label: string; value: ReactNode; tone?: "neutral" | "neon" }) {
  return (
    <div className="card-surface flex items-center gap-4 p-4 sm:p-5">
      <span
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
          tone === "neon" ? "border-neon/30 bg-surface-3 text-ink" : "border-line bg-surface-2 text-ink-2"
        )}
        aria-hidden="true"
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0">
        <p className={cn("font-mono text-2xl font-bold leading-none sm:text-3xl", tone === "neon" ? "text-neon" : "text-ink")}>{value}</p>
        <p className="mt-2 text-xs text-ink-2 sm:text-sm">{label}</p>
      </div>
    </div>
  );
}

/** Page 10: Area - the public complaints of one area / town, with a summary, filters and paging. */
export default async function AreaPage({ params, searchParams }: AreaPageProps) {
  const { locale, slug } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const a = m.areas;
  const f = m.feed;
  const loc = toAppLocale(locale);
  const area = areaFromSlug(slug);
  const base = `/${locale}/areas/${encodeURIComponent(area)}`;

  const category = SERVER_CATEGORIES.some((c) => c.id === query.category) ? query.category : undefined;
  const status = query.status && PUBLIC_STATUSES.includes(query.status) ? query.status : undefined;
  const sort: Sort = (SORTS as readonly string[]).includes(query.sort ?? "") ? (query.sort as Sort) : "newest";
  const page = Math.max(Number.parseInt(query.page ?? "1", 10) || 1, 1);
  const hasFilters = Boolean(category || status);

  // Builds an area URL. Changing a filter or the sort order always goes back to page 1.
  const href = (next: { category?: string; status?: string; sort?: string; page?: number }) => {
    const merged = {
      category,
      status,
      sort: sort === "newest" ? undefined : sort,
      page: undefined as number | undefined,
      ...next,
    };
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(merged)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) continue;
      qs.set(key, String(value));
    }
    const str = qs.toString();
    return str ? `${base}?${str}` : base;
  };

  const [result, sample, topAreas, mapResult, scoreboardResult] = await Promise.all([
    loadAreaPage(area, { category, status, sort, page }, LIST_PAGE_SIZE),
    loadAreaPage(area, { sort: "newest", page: 1 }, SAMPLE_SIZE),
    loadTopAreas(),
    loadMapPoints(),
    loadScoreboard(area),
  ]);
  const scoreboard = scoreboardResult.data;

  const total = sample.total;
  // Small and medium areas fit in one sample, so every breakdown is computed from it with no extra queries.
  // Large areas fall back to exact count queries.
  const complete = sample.items.length >= total;
  // Large areas only: exact counts, also cached (one page of size 1 is enough to read the total).
  const countOf = (options: { status?: string; category?: string }) =>
    loadAreaPage(area, { ...options, sort: "newest", page: 1 }, 1).then((r) => r.total);
  const breakdownCategories = SERVER_CATEGORIES.filter((c) => c.id !== "sensitive_activity");

  let pending = 0;
  let inProgress = 0;
  let resolved = 0;
  let categoryCounts: { id: string; count: number }[] = [];
  if (total > 0 && complete) {
    for (const item of sample.items) {
      if (item.status === "published") pending += 1;
      else if (item.status === "in_progress") inProgress += 1;
      else if (item.status === "resolved_department" || item.status === "resolved_community") resolved += 1;
    }
    categoryCounts = breakdownCategories.map((c) => ({ id: c.id, count: sample.items.filter((i) => i.category === c.id).length }));
  } else if (total > 0) {
    const [p, ip, rd, rc, ...perCategory] = await Promise.all([
      countOf({ status: "published" }),
      countOf({ status: "in_progress" }),
      countOf({ status: "resolved_department" }),
      countOf({ status: "resolved_community" }),
      ...breakdownCategories.map((c) => countOf({ category: c.id })),
    ]);
    pending = p;
    inProgress = ip;
    resolved = rd + rc;
    categoryCounts = breakdownCategories.map((c, i) => ({ id: c.id, count: perCategory[i] }));
  }
  categoryCounts = categoryCounts.filter((c) => c.count > 0).sort((x, y) => y.count - x.count);
  const topCount = categoryCounts[0]?.count ?? 1;

  // Authorities that handle reports in this area (from the sampled reports).
  const authorityMap = new Map<string, { slug: string; name: string; short: string; count: number }>();
  for (const item of sample.items) {
    const existing = authorityMap.get(item.authority.slug);
    if (existing) existing.count += 1;
    else
      authorityMap.set(item.authority.slug, {
        slug: item.authority.slug,
        name: isUrdu ? item.authority.nameUr : item.authority.nameEn,
        short: item.authority.shortName,
        count: 1,
      });
  }
  const authorities = [...authorityMap.values()].sort((x, y) => y.count - x.count).slice(0, 6);

  const mapPoints = mapResult.data
    .filter((point) => point.areaName === area && Number.isFinite(point.latitude) && Number.isFinite(point.longitude))
    .map((point) => ({
      id: point.id,
      latitude: point.latitude,
      longitude: point.longitude,
      resolved: point.status === "resolved_department" || point.status === "resolved_community",
    }));

  const resolvedShare = total > 0 ? Math.round((resolved / total) * 100) : 0;

  // Landing-page copy: only real numbers from the scoreboard / sampled reports, never invented facts.
  const publicTotal = scoreboard.open + scoreboard.resolved;
  const listFormat = (items: string[]) => {
    try {
      return new Intl.ListFormat(isUrdu ? "ur" : "en", { style: "long", type: "conjunction" }).format(items);
    } catch {
      return items.join(isUrdu ? "، " : ", ");
    }
  };
  const topCategoryNames = categoryCounts.slice(0, 3).map((row) => {
    const cat = SERVER_CATEGORIES.find((c) => c.id === row.id);
    return cat ? (isUrdu ? cat.labelUr : cat.labelEn) : row.id;
  });
  const introCounts = {
    area,
    total: formatNumber(publicTotal, loc),
    resolved: formatNumber(scoreboard.resolved, loc),
    open: formatNumber(scoreboard.open, loc),
  };
  const intro =
    publicTotal === 0
      ? formatMessage(a.introEmpty, { area })
      : topCategoryNames.length > 0
        ? formatMessage(a.introWithData, { ...introCounts, categories: listFormat(topCategoryNames) })
        : formatMessage(a.introNoCategories, introCounts);
  const authorityNames = authorities.slice(0, 3).map((x) => x.short);
  const faqs = [
    {
      q: formatMessage(a.faq1Q, { area }),
      a: publicTotal > 0 ? formatMessage(a.faq1A, introCounts) : formatMessage(a.faq1None, { area }),
    },
    {
      q: formatMessage(a.faq2Q, { area }),
      a:
        authorityNames.length > 0
          ? formatMessage(a.faq2A, { area, authorities: listFormat(authorityNames) })
          : formatMessage(a.faq2None, { area }),
    },
    { q: a.faq3Q, a: a.faq3A },
  ];
  const unavailable = result.unavailable || sample.unavailable || scoreboardResult.unavailable;
  const otherAreas = topAreas.filter((x) => x.name !== area).slice(0, 8);

  const statusLabel = (s: string) => {
    const meta = STATUS_META[s as ComplaintStatus];
    return isUrdu ? meta.labelUr : meta.labelEn;
  };
  const sortLabels: Record<Sort, string> = { newest: f.sortNewest, affected: f.sortAffected, overdue: f.sortOverdue };

  return (
    <>
      {/* ------------------------------------------------------------ Hero */}
      <PageHero
        compact
        eyebrow={a.eyebrow}
        title={area}
        subtitle={formatMessage(a.subtitle, { area })}
        action={
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <LinkButton href={`/${locale}/map`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
              <Icon name="map" size={18} />
              {a.mapCta}
            </LinkButton>
            <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-6 sm:w-auto">
              <Icon name="plus" size={20} />
              {a.reportCta}
            </LinkButton>
          </div>
        }
      />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : (
          <>
            {/* ------------------------------------------------- Intro (real numbers only) */}
            <section aria-labelledby="area-intro" className="mb-8 max-w-3xl">
              <h2 id="area-intro" className="text-base font-semibold text-ink sm:text-lg">
                {formatMessage(a.introTitle, { area })}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{intro}</p>
            </section>

            {/* ------------------------------------------------- Scoreboard (exact numbers, numbers only) */}
            <Reveal>
              <section aria-labelledby="area-scoreboard" className="mb-8">
                <h2 id="area-scoreboard" className="text-base font-semibold text-ink sm:text-lg">
                  {a.scoreboardTitle}
                </h2>
                <p className="mb-4 mt-1 text-xs text-ink-3 sm:text-sm">{a.scoreboardSub}</p>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  <StatTile icon="inbox" label={a.scoreOpen} value={formatNumber(scoreboard.open, loc)} />
                  <StatTile icon="check-circle" tone="neon" label={a.scoreResolved} value={formatNumber(scoreboard.resolved, loc)} />
                  <StatTile
                    icon="clock"
                    label={a.scoreOldest}
                    value={
                      scoreboard.oldestOpenDays === null
                        ? "—"
                        : formatMessage(a.scoreDays, { count: formatNumber(scoreboard.oldestOpenDays, loc) })
                    }
                  />
                  <StatTile icon="alert-triangle" label={a.scoreOverdue} value={formatNumber(scoreboard.overdue, loc)} />
                </div>
              </section>
            </Reveal>

            {/* ------------------------------------------------- Summary */}
            {total > 0 && (
              <Reveal>
                <section aria-label={a.statsLabel} className="mb-8">
                  <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <StatTile icon="file-text" label={a.statTotal} value={<CountUp value={total} locale={loc} />} />
                    <StatTile icon="clock" label={a.statPending} value={<CountUp value={pending} locale={loc} />} />
                    <StatTile icon="refresh" label={a.statInProgress} value={<CountUp value={inProgress} locale={loc} />} />
                    <StatTile icon="check-circle" tone="neon" label={a.statResolved} value={<CountUp value={resolved} locale={loc} />} />
                  </div>

                  <div className="card-surface mt-3 flex flex-col gap-3 p-4 sm:mt-4 sm:p-5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-sm font-semibold text-ink">{a.resolutionTitle}</h2>
                      <p className="font-mono text-lg font-bold text-neon" dir="ltr">
                        <CountUp value={resolvedShare} locale={loc} />%
                      </p>
                    </div>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full bg-surface-3"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={resolvedShare}
                      aria-label={a.resolutionTitle}
                    >
                      <div
                        className="h-full rounded-full bg-neon transition-[width] duration-700"
                        style={{ width: `${resolvedShare}%` }}
                      />
                    </div>
                    <p className="text-xs text-ink-3 sm:text-sm">
                      {resolved > 0 ? formatMessage(a.resolutionNote, { percent: formatNumber(resolvedShare, loc) }) : a.resolutionNone}
                    </p>
                  </div>
                </section>
              </Reveal>
            )}

            {/* ------------------------------------------------- Insights */}
            {total > 0 && (categoryCounts.length > 0 || mapPoints.length > 0) && (
              <Reveal>
                <div className="mb-8 grid gap-4 lg:grid-cols-2">
                  {categoryCounts.length > 0 && (
                    <section className="card-surface flex flex-col gap-5 p-5 sm:p-6" aria-labelledby="area-categories">
                      <div>
                        <h2 id="area-categories" className="text-base font-semibold text-ink sm:text-lg">
                          {a.categoryTitle}
                        </h2>
                        <p className="mt-1 text-xs text-ink-3 sm:text-sm">{a.categorySub}</p>
                      </div>
                      <ul className="flex flex-col gap-3">
                        {categoryCounts.map((row) => {
                          const cat = SERVER_CATEGORIES.find((c) => c.id === row.id);
                          if (!cat) return null;
                          return (
                            <li key={row.id}>
                              <Link
                                href={href({ category: row.id })}
                                className="group flex flex-col gap-2 rounded-lg py-1 transition-colors duration-200"
                              >
                                <span className="flex items-center justify-between gap-3 text-sm">
                                  <span className="flex min-w-0 items-center gap-2 text-ink-2 transition-colors duration-200 group-hover:text-ink">
                                    <span className="text-neon" aria-hidden="true">
                                      <CategoryIcon id={cat.id} size={16} />
                                    </span>
                                    <span className="truncate">{isUrdu ? cat.labelUr : cat.labelEn}</span>
                                  </span>
                                  <span className="font-mono text-sm font-semibold text-ink tabular">{formatNumber(row.count, loc)}</span>
                                </span>
                                <span className="h-2 w-full overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                                  <span
                                    className="block h-full rounded-full bg-neon/80 transition-[width,background-color] duration-700 group-hover:bg-neon"
                                    style={{ width: `${Math.max(4, Math.round((row.count / topCount) * 100))}%` }}
                                  />
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}

                  {mapPoints.length > 0 && (
                    <section className="card-surface flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="area-map">
                      <div className="flex items-start justify-between gap-3">
                        <h2 id="area-map" className="text-base font-semibold text-ink sm:text-lg">
                          {a.mapTitle}
                        </h2>
                        <Link
                          href={`/${locale}/map`}
                          className="link-underline inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-neon"
                        >
                          {a.mapFull}
                          <Icon name="arrow-right" size={14} mirror />
                        </Link>
                      </div>
                      <AreaMiniMap
                        points={mapPoints}
                        label={a.mapLabel}
                        legendResolved={a.mapLegendResolved}
                        legendOpen={a.mapLegendOpen}
                      />
                    </section>
                  )}
                </div>

                {authorities.length > 0 && (
                  <section className="card-surface mb-8 p-5 sm:p-6" aria-labelledby="area-authorities">
                    <h2 id="area-authorities" className="text-base font-semibold text-ink sm:text-lg">
                      {a.authoritiesTitle}
                    </h2>
                    <p className="mt-1 text-xs text-ink-3 sm:text-sm">{a.authoritiesSub}</p>
                    <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {authorities.map((authority) => (
                        <li key={authority.slug}>
                          <Link
                            href={`/${locale}/authorities/${authority.slug}`}
                            className="hover-lift group flex min-h-16 items-center gap-3 rounded-xl border border-line bg-surface-2 p-3.5"
                          >
                            <span
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink"
                              aria-hidden="true"
                            >
                              <Icon name="building" size={18} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-ink">{authority.short}</span>
                              <span className="block truncate text-xs text-ink-3">
                                {complete ? formatMessage(a.reportsCount, { count: formatNumber(authority.count, loc) }) : authority.name}
                              </span>
                            </span>
                            <Icon
                              name="arrow-right"
                              size={16}
                              mirror
                              className="text-ink-3 transition-colors duration-200 group-hover:text-neon"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </Reveal>
            )}

            {/* ------------------------------------------------- Toolbar */}
            {total > 0 && (
              <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
                <FilterChips
                  scroll
                  label={a.filterCategory}
                  chips={[
                    { label: f.filterAll, href: href({ category: undefined }), active: !category },
                    ...SERVER_CATEGORIES.map((c) => ({
                      label: isUrdu ? c.labelUr : c.labelEn,
                      href: href({ category: c.id }),
                      active: category === c.id,
                      icon: <CategoryIcon id={c.id} size={16} />,
                    })),
                  ]}
                />
                <div className="h-px bg-line/60" aria-hidden="true" />
                <FilterChips
                  scroll
                  label={a.filterStatus}
                  chips={[
                    { label: f.filterAll, href: href({ status: undefined }), active: !status },
                    ...PUBLIC_STATUSES.map((s) => ({ label: statusLabel(s), href: href({ status: s }), active: status === s })),
                  ]}
                />
              </div>
            )}

            {/* ------------------------------------------------- Results bar */}
            {total > 0 && (
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3" aria-live="polite">
                  <p className="text-sm text-ink-2">
                    {formatMessage(m.pagination.results, { count: formatNumber(result.total, loc) })}
                  </p>
                  {hasFilters && (
                    <Link
                      href={href({ category: undefined, status: undefined })}
                      className="link-underline text-xs font-semibold text-ink-2 hover:text-ink"
                    >
                      {f.clearAll}
                    </Link>
                  )}
                </div>
                <SortTabs
                  label={a.sortLabel}
                  options={SORTS.map((s) => ({
                    label: sortLabels[s],
                    href: href({ sort: s === "newest" ? undefined : s }),
                    active: sort === s,
                  }))}
                />
              </div>
            )}

            {/* ------------------------------------------------- List */}
            {result.items.length === 0 ? (
              <EmptyState
                icon={<Icon name="map-pin" size={28} />}
                title={a.emptyTitle}
                message={hasFilters || page > 1 ? a.emptyFiltered : a.emptyAll}
              >
                <div className="mt-2 flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
                  {hasFilters && (
                    <LinkButton href={href({ category: undefined, status: undefined })} variant="outline" className="w-full sm:w-auto">
                      {f.clearAll}
                    </LinkButton>
                  )}
                  {!hasFilters && page > 1 && (
                    <LinkButton href={base} variant="outline" className="w-full sm:w-auto">
                      {m.pagination.backToFirst}
                    </LinkButton>
                  )}
                  <LinkButton href={`/${locale}/report`} className="w-full sm:w-auto">
                    <Icon name="plus" size={18} />
                    {a.reportCta}
                  </LinkButton>
                </div>
              </EmptyState>
            ) : (
              <>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {result.items.map((complaint, index) => (
                    <li key={complaint.id}>
                      <Reveal delay={(index % 3) * 70} className="h-full">
                        <ComplaintCard complaint={complaint} />
                      </Reveal>
                    </li>
                  ))}
                </ul>
                <Pagination
                  locale={locale}
                  page={result.page}
                  totalPages={result.totalPages}
                  hrefForPage={(n) => href({ page: n })}
                />
              </>
            )}

            {/* ------------------------------------------------- How to report + FAQ (plain HTML, no FAQ schema) */}
            <section className="mt-14 grid gap-4 border-t border-white/8 pt-10 lg:grid-cols-2" aria-labelledby="area-how">
              <div className="card-surface flex flex-col gap-3 p-5 sm:p-6">
                <h2 id="area-how" className="text-base font-semibold text-ink sm:text-lg">
                  {formatMessage(a.howTitle, { area })}
                </h2>
                <p className="text-sm leading-relaxed text-ink-2">{a.howBody}</p>
                <div className="mt-1 flex flex-col gap-3 sm:flex-row">
                  <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-6 sm:w-auto">
                    <Icon name="plus" size={18} />
                    {a.reportCta}
                  </LinkButton>
                  <LinkButton href={`/${locale}/track`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
                    {a.howTrack}
                  </LinkButton>
                </div>
              </div>
              <div className="card-surface flex flex-col gap-4 p-5 sm:p-6">
                <h2 className="text-base font-semibold text-ink sm:text-lg">{a.faqTitle}</h2>
                <dl className="flex flex-col gap-4">
                  {faqs.map((item) => (
                    <div key={item.q}>
                      <dt className="text-sm font-semibold text-ink">{item.q}</dt>
                      <dd className="mt-1 text-sm leading-relaxed text-ink-2">{item.a}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>

            {/* ------------------------------------------------- Other areas */}
            {otherAreas.length > 0 && (
              <Reveal>
                <section className="mt-14 border-t border-white/8 pt-10" aria-labelledby="other-areas">
                  <h2 id="other-areas" className="text-xl font-semibold text-ink sm:text-2xl">
                    {a.otherAreas}
                  </h2>
                  <p className="mt-1.5 text-sm text-ink-2">{a.otherAreasSub}</p>
                  <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {otherAreas.map((other) => (
                      <li key={other.name}>
                        <Link
                          href={`/${locale}/areas/${encodeURIComponent(other.name)}`}
                          className="card-surface hover-lift group flex min-h-16 items-center gap-3 p-4"
                        >
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink"
                            aria-hidden="true"
                          >
                            <Icon name="map-pin" size={18} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-ink">{other.name}</span>
                            <span className="block text-xs text-ink-3">
                              {formatMessage(a.reportsCount, { count: formatNumber(other.count, loc) })}
                            </span>
                          </span>
                          <Icon
                            name="arrow-right"
                            size={16}
                            mirror
                            className="text-ink-3 transition-colors duration-200 group-hover:text-neon"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </Reveal>
            )}
          </>
        )}
      </PageContainer>
    </>
  );
}
