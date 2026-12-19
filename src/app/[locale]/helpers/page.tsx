import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/motion";
import { Icon, cn } from "@/components/ui";
import HelperBadge from "@/components/helpers/HelperBadge";
import type { HelperTypeFilter } from "@/lib/helper-ranking";
import type { RankingPeriod } from "@/lib/ranking";
import { formatMessage, getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import { getHelperRankingResult } from "../../_lib/data";
import { formatNumber, toAppLocale } from "../../_lib/format";
import EmptyState from "../../_components/EmptyState";
import FilterChips from "../../_components/FilterChips";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ServiceUnavailable from "../../_components/ServiceUnavailable";
import SortTabs from "../feed/SortTabs";

export const dynamic = "force-dynamic";

const PERIODS: RankingPeriod[] = ["week", "month", "year", "all"];
const TYPES: HelperTypeFilter[] = ["all", "individual", "ngo", "party"];

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).helpers;
  // Canonical is always the clean URL: ?period= and ?type= variants all point to /{locale}/helpers.
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/helpers", title: t.title, description: t.subtitle });
}

function Metric({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-ink-3">{label}</dt>
      <dd className={cn("mt-0.5 font-mono text-base font-semibold tabular", danger ? "text-danger" : "text-ink")}>{value}</dd>
    </div>
  );
}

/**
 * Helpers ranking: people and groups whose fixes the community confirmed.
 * This is NOT the authority ranking (that one is /rankings) and the page says so clearly.
 * Every helper type is shown with the same card: no logo, colour or slogan.
 */
export default async function HelpersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ period?: string; type?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const h = m.helpers;
  const r = m.rankings;
  const types = m.helperType as Record<string, string>;

  const period: RankingPeriod = PERIODS.includes(query.period as RankingPeriod) ? (query.period as RankingPeriod) : "all";
  const type: HelperTypeFilter = TYPES.includes(query.type as HelperTypeFilter) ? (query.type as HelperTypeFilter) : "all";

  const { data: ranking, unavailable } = await getHelperRankingResult(period, type);

  const periodLabels: Record<RankingPeriod, string> = { week: r.periodWeek, month: r.periodMonth, year: r.periodYear, all: r.periodAll };
  const hrefFor = (p: RankingPeriod, t: HelperTypeFilter) => {
    const qs = new URLSearchParams();
    if (p !== "all") qs.set("period", p);
    if (t !== "all") qs.set("type", t);
    const s = qs.toString();
    return `/${locale}/helpers${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHero compact eyebrow={h.eyebrow} title={h.title} subtitle={h.subtitle} />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {/* Clear message: this is not the authority ranking. */}
        <div className="mb-8 flex flex-col gap-3 rounded-xl border border-line bg-surface-1 px-4 py-3 text-sm text-ink-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2.5 leading-relaxed">
            <Icon name="info" size={18} className="mt-0.5 shrink-0 text-neon" />
            <span>{h.notAuthorityRanking}</span>
          </p>
          <Link href={`/${locale}/rankings`} className="link-underline inline-flex w-fit shrink-0 items-center gap-1.5 font-semibold text-neon">
            {r.title}
            <Icon name="arrow-right" size={16} mirror />
          </Link>
        </div>

        <div className="mb-8 flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="tracking-overline text-xs font-medium text-ink-3">{r.periodLabel}</span>
            <SortTabs
              label={r.periodLabel}
              options={PERIODS.map((p) => ({ label: periodLabels[p], href: hrefFor(p, type), active: period === p }))}
            />
          </div>
          <FilterChips
            label={h.colType}
            chips={TYPES.map((t) => ({
              label: t === "all" ? h.filterAllTypes : (types[t] ?? t),
              href: hrefFor(period, t),
              active: type === t,
            }))}
          />
        </div>

        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : ranking.length === 0 ? (
          <EmptyState icon={<Icon name="trophy" size={28} />} title={h.title} message={h.empty} />
        ) : (
          <ol className="flex flex-col gap-3">
            {ranking.map((x, index) => (
              <li key={x.slug}>
                <Reveal delay={(index % 4) * 50}>
                  <div className="card-surface grid items-center gap-x-4 gap-y-4 p-4 sm:p-5 lg:grid-cols-[3rem_minmax(0,1.6fr)_repeat(3,5.5rem)]">
                    <div className="flex min-w-0 items-center gap-3 lg:contents">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 font-mono text-sm font-bold text-ink"
                        aria-label={formatMessage(r.rankLabel, { rank: formatNumber(index + 1, loc) })}
                      >
                        {formatNumber(index + 1, loc)}
                      </span>
                      <HelperBadge
                        helper={{ slug: x.slug, nameEn: x.nameEn, nameUr: x.nameUr, helperType: x.helperType }}
                        locale={loc}
                      />
                    </div>
                    <dl className="grid grid-cols-3 gap-3 lg:contents">
                      <Metric label={h.colSolved} value={formatNumber(x.solvedCount, loc)} />
                      <Metric label={h.colRejected} value={formatNumber(x.rejectedCount, loc)} danger={x.rejectedCount > 0} />
                      <Metric label={h.colScore} value={formatNumber(x.score, loc)} />
                    </dl>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        )}
      </PageContainer>
    </>
  );
}
