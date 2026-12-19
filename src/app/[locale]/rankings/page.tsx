import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import type { ReactNode } from "react";
import { CountUp, Reveal } from "@/components/motion";
import { Icon, cn, type IconName } from "@/components/ui";
import type { AuthorityRanking, RankingPeriod } from "@/lib/ranking";
import { formatMessage, getMessages } from "@/messages";
import { getAuthoritiesResult, getRankingsResult, type DataResult } from "../../_lib/data";
import { formatNumber, toAppLocale, type AppLocale } from "../../_lib/format";
import { buildPageMetadata } from "../../_lib/seo";
import EmptyState from "../../_components/EmptyState";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ServiceUnavailable from "../../_components/ServiceUnavailable";
import SortTabs from "../feed/SortTabs";

// The page reads `searchParams` (?period=), so Next.js 16 renders it per request: a route-level `revalidate`
// would do nothing here. So the PAGE stays dynamic and the DATA is cached with unstable_cache instead
// (shared by every visitor and every ?period= value, 5 minutes). The ranking changes slowly, and a visitor
// no longer waits for the database on every visit.
// A failed database answer is NEVER stored: the cached function throws when the data is "unavailable",
// unstable_cache stores nothing for a throw, and the very next visit asks the database again. So "unavailable"
// never outlives the real outage. Rankings hold only public numbers (no cookies, no per-user data).
const DATA_REVALIDATE_SECONDS = 300;

const cachedRankings = unstable_cache(
  async (period: RankingPeriod) => {
    const result = await getRankingsResult(period);
    if (result.unavailable) throw new Error("rankings unavailable");
    return result.data;
  },
  ["rankings-page-rankings"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

const cachedAuthorities = unstable_cache(
  async () => {
    const result = await getAuthoritiesResult();
    if (result.unavailable) throw new Error("authorities unavailable");
    return result.data;
  },
  ["rankings-page-authorities"],
  { revalidate: DATA_REVALIDATE_SECONDS }
);

/** Cached read that turns the "not stored" throw back into the usual `unavailable` marker. */
async function readCached<T>(read: () => Promise<T>, empty: T): Promise<DataResult<T>> {
  try {
    return { data: await read(), unavailable: false };
  } catch {
    return { data: empty, unavailable: true };
  }
}

const PERIODS: RankingPeriod[] = ["week", "month", "year", "all"];

// The page has no long description in the message files, so the search-result text is kept here (en / ur).
const DESCRIPTION = {
  en: "See which Karachi authorities resolve public complaints, and how fast. Accountability rankings for KMC, water, electricity, gas and road bodies.",
  ur: "دیکھیں کہ کراچی کے کون سے ادارے عوامی شکایات حل کرتے ہیں اور کتنی جلدی۔ کے ایم سی، پانی، بجلی اور گیس کے اداروں کی کارکردگی کی درجہ بندی۔",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const lang = locale === "ur" ? "ur" : "en";
  // Canonical is always the clean URL: query variants all point to /{locale}/rankings.
  return buildPageMetadata({ locale: lang, path: "/rankings", title: getMessages(locale).rankings.title, description: DESCRIPTION[lang] });
}

const ROW_GRID = "lg:grid-cols-[3rem_minmax(0,1.5fr)_minmax(0,1.3fr)_5.5rem_5rem_5rem_5rem]";

function StatTile({ icon, label, value, tone = "neutral" }: { icon: IconName; label: string; value: ReactNode; tone?: "neutral" | "neon" }) {
  return (
    <div className="card-surface flex items-center gap-4 p-4 sm:p-5">
      <span
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border",
          tone === "neon" ? "border-neon/30 bg-surface-3 text-ink" : "border-line bg-surface-2 text-ink-2"
        )}
        aria-hidden="true"
      >
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0">
        <p className={cn("numeral text-3xl sm:text-4xl", tone === "neon" ? "text-neon" : "text-ink")}>{value}</p>
        <p className="mt-2 text-xs text-ink-2 sm:text-sm">{label}</p>
      </div>
    </div>
  );
}

function ProgressBar({ percent, label, strong = false }: { percent: number; label: string; strong?: boolean }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-surface-3"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      aria-label={label}
    >
      <div
        className={cn("h-full rounded-full bg-neon transition-[width] duration-700", strong ? "" : "opacity-60")}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

function Metric({ label, value, danger = false }: { label: string; value: ReactNode; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-ink-3">{label}</dt>
      <dd className={cn("mt-0.5 font-mono text-base font-semibold tabular", danger ? "text-danger" : "text-ink")}>{value}</dd>
    </div>
  );
}

/** Page 11: Rankings - the public accountability scorecard of every authority. */
export default async function RankingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { locale } = await params;
  const { period: periodParam } = await searchParams;
  const isUrdu = locale === "ur";
  const loc: AppLocale = toAppLocale(locale);
  const m = getMessages(locale);
  const r = m.rankings;
  const period: RankingPeriod = PERIODS.includes(periodParam as RankingPeriod) ? (periodParam as RankingPeriod) : "all";

  const [{ data: rankings, unavailable }, authorityResult] = await Promise.all([
    readCached(() => cachedRankings(period), [] as AuthorityRanking[]),
    readCached(() => cachedAuthorities(), []),
  ]);
  const slugById = new Map(authorityResult.data.map((a) => [a.id, a.slug]));

  const periodLabels: Record<RankingPeriod, string> = {
    week: r.periodWeek,
    month: r.periodMonth,
    year: r.periodYear,
    all: r.periodAll,
  };

  const totalReceived = rankings.reduce((sum, x) => sum + x.totalReceived, 0);
  const totalResolved = rankings.reduce((sum, x) => sum + x.totalResolved, 0);
  const overallRate = totalReceived > 0 ? Math.round((totalResolved / totalReceived) * 100) : 0;

  const podium = rankings.slice(0, 3);
  const rest = rankings.slice(3);
  const nameOf = (x: AuthorityRanking) => (isUrdu ? x.nameUr : x.nameEn);
  const hrefOf = (x: AuthorityRanking) => {
    const slug = slugById.get(x.authorityId);
    return slug ? `/${locale}/authorities/${slug}` : null;
  };
  const days = (x: AuthorityRanking) =>
    x.avgResolutionDays === null ? "-" : `${formatNumber(x.avgResolutionDays, loc)}`;

  const methodItems: { icon: IconName; title: string; text: string }[] = [
    { icon: "check-circle", title: r.methodResolvedTitle, text: r.methodResolvedText },
    { icon: "clock", title: r.methodSpeedTitle, text: r.methodSpeedText },
    { icon: "alert-triangle", title: r.methodOverdueTitle, text: r.methodOverdueText },
    { icon: "refresh", title: r.methodReopenedTitle, text: r.methodReopenedText },
  ];

  return (
    <>
      <PageHero compact eyebrow={r.eyebrow} title={r.title} subtitle={r.subtitle} />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {/* Helpers have their own, separate ranking. This is the only change on this page. */}
        <Link href={`/${locale}/helpers`} className="link-underline mb-6 inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-neon">
          {m.helpers.rankingsLink}
          <Icon name="arrow-right" size={16} mirror />
        </Link>

        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="tracking-overline text-xs font-medium text-ink-3">{r.periodLabel}</span>
          <SortTabs
            label={r.periodLabel}
            options={PERIODS.map((p) => ({
              label: periodLabels[p],
              href: p === "all" ? `/${locale}/rankings` : `/${locale}/rankings?period=${p}`,
              active: period === p,
            }))}
          />
        </div>

        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : rankings.length === 0 ? (
          <EmptyState icon={<Icon name="trophy" size={28} />} title={r.emptyTitle} message={r.emptyText} />
        ) : (
          <>
            {/* ------------------------------------------------- Summary */}
            <Reveal>
              <section aria-label={r.summaryLabel} className="mb-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <StatTile icon="building" label={r.statAuthorities} value={<CountUp value={rankings.length} locale={loc} />} />
                <StatTile icon="file-text" label={r.statReceived} value={<CountUp value={totalReceived} locale={loc} />} />
                <StatTile icon="check-circle" label={r.statResolved} value={<CountUp value={totalResolved} locale={loc} />} />
                <StatTile
                  icon="target"
                  tone="neon"
                  label={r.statRate}
                  value={
                    <span dir="ltr">
                      <CountUp value={overallRate} locale={loc} />%
                    </span>
                  }
                />
              </section>
            </Reveal>

            {/* ------------------------------------------------- Podium */}
            <section aria-labelledby="podium-title" className="mb-12">
              <h2 id="podium-title" className="mb-5 text-xl font-semibold text-ink sm:text-2xl">
                {r.podiumTitle}
              </h2>
              <ol className="grid items-end gap-4 md:grid-cols-3">
                {podium.map((x, index) => {
                  const first = index === 0;
                  const href = hrefOf(x);
                  return (
                    <li key={x.authorityId} className={cn(index === 0 && "md:order-2", index === 1 && "md:order-1", index === 2 && "md:order-3")}>
                      <Reveal delay={index * 90} className="h-full">
                        <article
                          className={cn(
                            "card-surface relative flex h-full flex-col gap-5 p-5 sm:p-6",
                            first && "border-neon/40 md:pt-9 md:pb-8"
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span
                              className={cn(
                                "numeral flex h-14 w-14 items-center justify-center rounded-[var(--radius-card)] text-3xl",
                                first ? "bg-lime text-on-lime" : "border border-[var(--card-border)] bg-transparent text-ink"
                              )}
                              aria-label={formatMessage(r.rankLabel, { rank: formatNumber(index + 1, loc) })}
                            >
                              {formatNumber(index + 1, loc)}
                            </span>
                            {first && (
                              <span className="text-ink" aria-hidden="true">
                                <Icon name="trophy" size={26} />
                              </span>
                            )}
                          </div>

                          <div className="min-w-0">
                            <h3 className="truncate text-lg font-semibold text-ink">{x.shortName}</h3>
                            <p className="mt-1 line-clamp-2 text-sm text-ink-2">{nameOf(x)}</p>
                          </div>

                          <div className="flex flex-col gap-2.5">
                            <div className="flex items-baseline justify-between gap-3">
                              <p className={cn("font-mono text-4xl font-bold leading-none", first ? "text-neon" : "text-ink")} dir="ltr">
                                {formatNumber(x.resolvedPercent, loc)}%
                              </p>
                              <p className="text-xs text-ink-3">{r.resolved}</p>
                            </div>
                            <ProgressBar percent={x.resolvedPercent} label={r.resolved} strong={first} />
                            <p className="text-xs text-ink-3">
                              {formatMessage(r.resolvedOf, { resolved: formatNumber(x.totalResolved, loc), total: formatNumber(x.totalReceived, loc) })}
                            </p>
                          </div>

                          <dl className="grid grid-cols-3 gap-3 border-t border-line/60 pt-4">
                            <Metric label={r.avgDays} value={days(x)} />
                            <Metric label={r.overdue} value={formatNumber(x.overdueCount, loc)} danger={x.overdueCount > 0} />
                            <Metric label={r.reopened} value={formatNumber(x.reopenedCount, loc)} />
                          </dl>

                          {href && (
                            <Link href={href} className="link-underline mt-auto inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-neon">
                              {r.viewAuthority}
                              <Icon name="arrow-right" size={14} mirror />
                            </Link>
                          )}
                        </article>
                      </Reveal>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* ------------------------------------------------- Full ranking */}
            {rest.length > 0 && (
              <section aria-labelledby="full-title" className="mb-14">
                <h2 id="full-title" className="text-xl font-semibold text-ink sm:text-2xl">
                  {r.fullTitle}
                </h2>
                <p className="mb-5 mt-1.5 text-sm text-ink-2">{r.fullSub}</p>

                <div
                  className={cn("tracking-overline mb-2 hidden items-center gap-4 px-5 text-xs font-medium text-ink-3 lg:grid", ROW_GRID)}
                  aria-hidden="true"
                >
                  <span>{r.colRank}</span>
                  <span>{r.colAuthority}</span>
                  <span>{r.resolved}</span>
                  <span>{r.avgDays}</span>
                  <span>{r.overdue}</span>
                  <span>{r.reopened}</span>
                  <span>{r.colScore}</span>
                </div>

                <ol className="flex flex-col gap-3">
                  {rest.map((x, index) => {
                    const rank = index + 4;
                    const href = hrefOf(x);
                    const body = (
                      <div className={cn("grid items-center gap-x-4 gap-y-4 p-4 sm:p-5 lg:py-4", ROW_GRID)}>
                        <div className="flex items-center gap-3 lg:contents">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 font-mono text-sm font-bold text-ink"
                            aria-label={formatMessage(r.rankLabel, { rank: formatNumber(rank, loc) })}
                          >
                            {formatNumber(rank, loc)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{x.shortName}</p>
                            <p className="truncate text-xs text-ink-3">{nameOf(x)}</p>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="font-mono text-base font-semibold text-neon" dir="ltr">
                              {formatNumber(x.resolvedPercent, loc)}%
                            </span>
                            <span className="text-xs text-ink-3">
                              {formatMessage(r.resolvedOf, { resolved: formatNumber(x.totalResolved, loc), total: formatNumber(x.totalReceived, loc) })}
                            </span>
                          </div>
                          <ProgressBar percent={x.resolvedPercent} label={r.resolved} />
                        </div>

                        <dl className="grid grid-cols-4 gap-3 lg:contents">
                          <Metric label={r.avgDays} value={days(x)} />
                          <Metric label={r.overdue} value={formatNumber(x.overdueCount, loc)} danger={x.overdueCount > 0} />
                          <Metric label={r.reopened} value={formatNumber(x.reopenedCount, loc)} />
                          <Metric label={r.colScore} value={formatNumber(x.score, loc)} />
                        </dl>
                      </div>
                    );
                    return (
                      <li key={x.authorityId}>
                        <Reveal delay={(index % 4) * 50}>
                          {href ? (
                            <Link href={href} className="card-surface hover-lift block">
                              {body}
                            </Link>
                          ) : (
                            <div className="card-surface">{body}</div>
                          )}
                        </Reveal>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </>
        )}

        {/* ------------------------------------------------- Method */}
        <Reveal>
          <section aria-labelledby="method-title" className="border-t border-white/8 pt-12">
            <h2 id="method-title" className="text-xl font-semibold text-ink sm:text-2xl">
              {r.methodTitle}
            </h2>
            <p className="mb-6 mt-1.5 max-w-2xl text-sm text-ink-2 sm:text-base">{r.methodSub}</p>

            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {methodItems.map((item) => (
                <li key={item.title} className="card-surface flex flex-col gap-3 p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                    <Icon name={item.icon} size={20} />
                  </span>
                  <h3 className="text-base font-semibold text-ink">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-ink-2">{item.text}</p>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex flex-col gap-3 card-filled p-5 sm:p-6">
              <p className="tracking-overline text-xs font-semibold text-neon">{r.formulaLabel}</p>
              <p className={cn("text-sm font-medium text-ink sm:text-base", !isUrdu && "font-mono")}>{r.formula}</p>
              <p className="flex items-start gap-2 text-sm text-ink-2">
                <span className="mt-1 shrink-0 text-ink-3" aria-hidden="true">
                  <Icon name="info" size={16} />
                </span>
                {r.notCounted}
              </p>
            </div>
          </section>
        </Reveal>
      </PageContainer>
    </>
  );
}
