import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/motion";
import { Badge, CategoryIcon, Icon, cn } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../../_lib/categories";
import { getAuthoritiesResult, getRankingsResult } from "../../_lib/data";
import { formatNumber, toAppLocale } from "../../_lib/format";
import { buildPageMetadata } from "../../_lib/seo";
import EmptyState from "../../_components/EmptyState";
import FilterChips from "../../_components/FilterChips";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ServiceUnavailable from "../../_components/ServiceUnavailable";

export const dynamic = "force-dynamic";

interface AuthoritiesPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; category?: string }>;
}

// The page has no long description in the message files, so the search-result text is kept here (en / ur).
const DESCRIPTION = {
  en: "Find out who is responsible for what in Karachi: KMC, water, electricity, gas and other bodies, with a live look at how each one handles complaints.",
  ur: "کراچی میں کون سا ادارہ کس مسئلے کا ذمہ دار ہے، یہ جانیں: کے ایم سی، پانی، بجلی، گیس اور دوسرے ادارے، اور ہر ایک شکایات پر کیا کر رہا ہے۔",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const lang = locale === "ur" ? "ur" : "en";
  // Canonical is always the clean URL: query variants all point to /{locale}/authorities.
  return buildPageMetadata({ locale: lang, path: "/authorities", title: getMessages(locale).authorities.title, description: DESCRIPTION[lang] });
}

const MAX_CHIPS = 4;

/** Page 12: Authorities - who is responsible for which kind of problem, with a live look at how each one performs. */
export default async function AuthoritiesPage({ params, searchParams }: AuthoritiesPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const a = m.authorities;
  const base = `/${locale}/authorities`;

  const category = SERVER_CATEGORIES.some((c) => c.id === query.category) ? query.category : undefined;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const hasFilters = Boolean(category || search);

  const href = (next: { q?: string; category?: string }) => {
    const merged = { q: search || undefined, category, ...next };
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(merged)) {
      if (value) qs.set(key, value);
    }
    const str = qs.toString();
    return str ? `${base}?${str}` : base;
  };

  const [{ data: all, unavailable }, rankingResult] = await Promise.all([getAuthoritiesResult(), getRankingsResult("all")]);
  const statsById = new Map(rankingResult.data.map((r) => [r.authorityId, r]));

  const needle = search.toLowerCase();
  const authorities = all.filter((x) => {
    if (category && !x.categories.includes(category)) return false;
    if (!needle) return true;
    return [x.nameEn, x.nameUr, x.shortName].some((text) => text.toLowerCase().includes(needle));
  });

  return (
    <>
      <PageHero
        compact
        eyebrow={a.eyebrow}
        title={a.title}
        subtitle={a.subtitle}
        action={
          <LinkButton href={`/${locale}/rankings`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
            <Icon name="trophy" size={18} />
            {a.rankingsCta}
          </LinkButton>
        }
      />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : (
          <>
            {/* ------------------------------------------------- Toolbar */}
            <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
              <form action={base} method="get" role="search" className="flex flex-wrap items-center gap-2">
                {category && <input type="hidden" name="category" value={category} />}
                <label htmlFor="authority-search" className="sr-only">
                  {a.searchLabel}
                </label>
                <div className="relative min-w-0 flex-1 sm:max-w-md">
                  <Icon name="search" size={18} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-3" />
                  <input
                    id="authority-search"
                    name="q"
                    type="search"
                    defaultValue={search}
                    maxLength={60}
                    placeholder={a.searchPlaceholder}
                    className="min-h-11 w-full rounded-xl border border-line bg-surface-2 ps-11 pe-4 text-[15px] text-ink placeholder:text-muted transition-[border-color,box-shadow] duration-200 focus:border-neon focus:outline-none focus:ring-[3px] focus:ring-neon/15"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-11 rounded-xl bg-lime px-5 text-[15px] font-semibold text-on-lime transition-[background-color,box-shadow] duration-200 hover:bg-lime-hover"
                >
                  {m.search.button}
                </button>
                {search && (
                  <Link href={href({ q: undefined })} className="text-sm font-medium text-neon hover:underline">
                    {m.search.clear}
                  </Link>
                )}
              </form>
              <div className="h-px bg-line/60" aria-hidden="true" />
              <FilterChips
                scroll
                label={a.filterCategory}
                chips={[
                  { label: m.feed.filterAll, href: href({ category: undefined }), active: !category },
                  ...SERVER_CATEGORIES.map((c) => ({
                    label: isUrdu ? c.labelUr : c.labelEn,
                    href: href({ category: c.id }),
                    active: category === c.id,
                    icon: <CategoryIcon id={c.id} size={16} />,
                  })),
                ]}
              />
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-3" aria-live="polite">
              <p className="text-sm text-ink-2">{formatMessage(a.resultsCount, { count: formatNumber(authorities.length, loc) })}</p>
              {hasFilters && (
                <Link href={base} className="link-underline text-xs font-semibold text-ink-2 hover:text-ink">
                  {a.clearAll}
                </Link>
              )}
            </div>

            {/* ------------------------------------------------- Grid */}
            {authorities.length === 0 ? (
              <EmptyState
                icon={<Icon name="building" size={28} />}
                title={a.emptyTitle}
                message={hasFilters ? a.emptyFiltered : a.emptyAll}
              >
                {hasFilters && (
                  <LinkButton href={base} variant="outline" className="mt-2 w-full sm:w-auto">
                    {a.clearAll}
                  </LinkButton>
                )}
              </EmptyState>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {authorities.map((authority, index) => {
                  const stats = statsById.get(authority.id);
                  const received = stats?.totalReceived ?? 0;
                  const shownCategories = authority.categories.slice(0, MAX_CHIPS);
                  const extra = authority.categories.length - shownCategories.length;
                  return (
                    <li key={authority.id}>
                      <Reveal delay={(index % 3) * 70} className="h-full">
                        <Link
                          href={`${base}/${authority.slug}`}
                          className="card-surface hover-lift group flex h-full flex-col gap-5 p-5"
                        >
                          <div className="flex items-start gap-3.5">
                            <span
                              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-neon/30 bg-neon/10 font-mono text-sm font-bold text-neon"
                              aria-hidden="true"
                              dir="ltr"
                            >
                              {authority.shortName.slice(0, 4)}
                            </span>
                            <div className="min-w-0">
                              <h2 className="truncate text-base font-semibold text-ink">{authority.shortName}</h2>
                              <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{isUrdu ? authority.nameUr : authority.nameEn}</p>
                            </div>
                          </div>

                          <ul className="flex flex-wrap gap-2" aria-label={a.filterCategory}>
                            {shownCategories.map((id) => {
                              const cat = SERVER_CATEGORIES.find((c) => c.id === id);
                              return (
                                <li
                                  key={id}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs text-ink-2"
                                >
                                  <span className="text-neon" aria-hidden="true">
                                    <CategoryIcon id={id} size={13} />
                                  </span>
                                  {cat ? (isUrdu ? cat.labelUr : cat.labelEn) : id}
                                </li>
                              );
                            })}
                            {extra > 0 && (
                              <li className="inline-flex items-center rounded-full border border-line/60 px-2.5 py-1 text-xs text-ink-3">
                                {formatMessage(a.moreCategories, { count: formatNumber(extra, loc) })}
                              </li>
                            )}
                          </ul>

                          <div className="mt-auto flex flex-col gap-3 border-t border-line/60 pt-4">
                            {received > 0 && stats ? (
                              <>
                                <div className="flex items-baseline justify-between gap-3">
                                  <span className="text-xs text-ink-3">{a.resolutionRate}</span>
                                  <span className="font-mono text-base font-semibold text-neon" dir="ltr">
                                    {formatNumber(stats.resolvedPercent, loc)}%
                                  </span>
                                </div>
                                <div
                                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3"
                                  role="progressbar"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={Math.round(stats.resolvedPercent)}
                                  aria-label={a.resolutionRate}
                                >
                                  <div className="h-full rounded-full bg-neon/80" style={{ width: `${Math.min(100, stats.resolvedPercent)}%` }} />
                                </div>
                                <dl className="grid grid-cols-3 gap-3">
                                  <div>
                                    <dt className="text-xs text-ink-3">{a.statOpen}</dt>
                                    <dd className="mt-0.5 font-mono text-base font-semibold text-ink tabular">{formatNumber(stats.pendingCount, loc)}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-xs text-ink-3">{a.statResolved}</dt>
                                    <dd className="mt-0.5 font-mono text-base font-semibold text-ink tabular">{formatNumber(stats.totalResolved, loc)}</dd>
                                  </div>
                                  <div>
                                    <dt className="text-xs text-ink-3">{a.statOverdue}</dt>
                                    <dd className={cn("mt-0.5 font-mono text-base font-semibold tabular", stats.overdueCount > 0 ? "text-danger" : "text-ink")}>
                                      {formatNumber(stats.overdueCount, loc)}
                                    </dd>
                                  </div>
                                </dl>
                                <div className="flex items-center justify-between gap-3">
                                  {stats.overdueCount > 0 ? (
                                    <Badge variant="overdue">{formatMessage(a.overdueBadge, { count: formatNumber(stats.overdueCount, loc) })}</Badge>
                                  ) : (
                                    <Badge variant="resolved">{a.noOverdue}</Badge>
                                  )}
                                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-neon">
                                    {a.viewDetails}
                                    <Icon name="arrow-right" size={14} mirror className="transition-transform duration-200 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                                  </span>
                                </div>
                              </>
                            ) : (
                              <div className="flex items-center justify-between gap-3">
                                <Badge variant="neutral">{a.noReports}</Badge>
                                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-neon">
                                  {a.viewDetails}
                                  <Icon name="arrow-right" size={14} mirror />
                                </span>
                              </div>
                            )}
                          </div>
                        </Link>
                      </Reveal>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* ------------------------------------------------- Help */}
            <Reveal>
              <section className="mt-12 flex flex-col gap-5 card-filled p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                <div className="flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-neon/30 bg-bg text-neon" aria-hidden="true">
                    <Icon name="megaphone" size={22} />
                  </span>
                  <div className="max-w-xl">
                    <h2 className="text-lg font-semibold text-ink">{a.helpTitle}</h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{a.helpText}</p>
                  </div>
                </div>
                <LinkButton href={`/${locale}/report`} className="min-h-12 w-full shrink-0 px-7 sm:w-auto">
                  <Icon name="plus" size={20} />
                  {m.feed.reportCta}
                </LinkButton>
              </section>
            </Reveal>
          </>
        )}
      </PageContainer>
    </>
  );
}
