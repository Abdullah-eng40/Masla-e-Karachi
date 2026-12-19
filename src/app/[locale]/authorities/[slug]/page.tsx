import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ComplaintCard } from "@/components/complaint";
import { STATUS_META, type ComplaintStatus } from "@/components/complaint/types";
import { CountUp, Reveal } from "@/components/motion";
import JsonLd from "@/components/seo/JsonLd";
import { CategoryIcon, Icon, cn, type IconName } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../../../_lib/categories";
import {
  getAuthorityBySlugResult,
  getComplaintPage,
  getRankingsResult,
  PUBLIC_STATUSES,
} from "../../../_lib/data";
import { formatNumber, toAppLocale } from "../../../_lib/format";
import { breadcrumbJsonLd, buildPageMetadata, governmentOrganizationJsonLd } from "../../../_lib/seo";
import EmptyState from "../../../_components/EmptyState";
import FilterChips from "../../../_components/FilterChips";
import LinkButton from "../../../_components/LinkButton";
import PageContainer from "../../../_components/PageContainer";
import Pagination from "../../../_components/Pagination";
import ServiceUnavailable from "../../../_components/ServiceUnavailable";
import SortTabs from "../../feed/SortTabs";

export const dynamic = "force-dynamic";

interface AuthorityPageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{ category?: string; status?: string; sort?: string; page?: string }>;
}

const SORTS = ["newest", "affected", "overdue"] as const;
type Sort = (typeof SORTS)[number];

/** Plain list of names: "A, B and C" (English) / "A، B اور C" (Urdu). */
function joinList(items: string[], isUrdu: boolean): string {
  try {
    return new Intl.ListFormat(isUrdu ? "ur" : "en", { style: "long", type: "conjunction" }).format(items);
  } catch {
    return items.join(isUrdu ? "، " : ", ");
  }
}

/** Category labels of an authority, in the page language (unknown ids are skipped). */
function categoryLabels(ids: string[], isUrdu: boolean): string[] {
  return ids
    .map((id) => SERVER_CATEGORIES.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((c) => (isUrdu ? c.labelUr : c.labelEn));
}

/**
 * Title "{Authority} - complaint status" and a description with the real numbers of the authority.
 * An authority that has received no complaints, or whose numbers cannot be loaded, is noindex,follow (thin page).
 */
export async function generateMetadata({ params }: { params: AuthorityPageProps["params"] }): Promise<Metadata> {
  const { locale, slug } = await params;
  const a = getMessages(locale).authorities;
  const loc = toAppLocale(locale);
  const isUrdu = loc === "ur";
  const { data: authority, unavailable } = await getAuthorityBySlugResult(slug);
  if (!authority) return { title: a.title, robots: { index: false, follow: true } };

  const rankingsResult = await getRankingsResult("all");
  const ranking = rankingsResult.data.find((r) => r.authorityId === authority.id);
  const name = isUrdu ? authority.nameUr : authority.nameEn;
  const labels = categoryLabels(authority.categories, isUrdu);
  const base = { name, short: authority.shortName, categories: labels.length > 0 ? joinList(labels, isUrdu) : a.categoriesUnknown };
  const hasData = !unavailable && !rankingsResult.unavailable && Boolean(ranking) && (ranking?.totalReceived ?? 0) > 0;

  const description =
    hasData && ranking
      ? formatMessage(a.metaDesc, {
          ...base,
          received: formatNumber(ranking.totalReceived, loc),
          resolved: formatNumber(ranking.totalResolved, loc),
          percent: formatNumber(ranking.resolvedPercent, loc),
          open: formatNumber(ranking.pendingCount, loc),
          overdue: formatNumber(ranking.overdueCount, loc),
        })
      : formatMessage(a.metaDescEmpty, base);

  const metadata = buildPageMetadata({
    locale: loc,
    path: `/authorities/${authority.slug}`,
    title: formatMessage(a.metaTitle, { name }),
    description,
  });
  return hasData ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

function StatTile({ icon, label, value, tone = "neutral" }: { icon: IconName; label: string; value: ReactNode; tone?: "neutral" | "neon" | "danger" }) {
  return (
    <div className="card-surface flex flex-col gap-3 p-4 sm:p-5">
      <span
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl border",
          tone === "neon" && "border-neon/30 bg-surface-3 text-ink",
          tone === "danger" && "border-danger/40 bg-danger/10 text-danger",
          tone === "neutral" && "border-line bg-surface-2 text-ink-2"
        )}
        aria-hidden="true"
      >
        <Icon name={icon} size={19} />
      </span>
      <div className="min-w-0">
        <p className={cn("font-mono text-2xl font-bold leading-none", tone === "neon" ? "text-neon" : tone === "danger" ? "text-danger" : "text-ink")}>
          {value}
        </p>
        <p className="mt-2 text-xs text-ink-2 sm:text-sm">{label}</p>
      </div>
    </div>
  );
}

/** Page 13: one authority - its responsibilities, performance numbers and the complaints assigned to it. */
export default async function AuthorityPage({ params, searchParams }: AuthorityPageProps) {
  const { locale, slug } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const a = m.authorities;
  const f = m.feed;
  const listUrl = `/${locale}/authorities`;

  const { data: authority, unavailable: authorityUnavailable } = await getAuthorityBySlugResult(slug);
  // A database failure must not look like "this authority does not exist".
  if (authorityUnavailable) {
    return (
      <PageContainer>
        <ServiceUnavailable isUrdu={isUrdu} />
      </PageContainer>
    );
  }
  if (!authority) notFound();

  const base = `${listUrl}/${authority.slug}`;
  const category = authority.categories.includes(query.category ?? "") ? query.category : undefined;
  const status = query.status && PUBLIC_STATUSES.includes(query.status) ? query.status : undefined;
  const sort: Sort = (SORTS as readonly string[]).includes(query.sort ?? "") ? (query.sort as Sort) : "newest";
  const page = Math.max(Number.parseInt(query.page ?? "1", 10) || 1, 1);
  const hasFilters = Boolean(category || status);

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

  const [rankingsResult, complaintsResult] = await Promise.all([
    getRankingsResult("all"),
    getComplaintPage({ authorityId: authority.id, category, status, sort, page }),
  ]);
  const rankings = rankingsResult.data;
  const ranking = rankings.find((r) => r.authorityId === authority.id);
  const position = ranking ? rankings.indexOf(ranking) + 1 : null;

  // Average days to resolve across every authority that has resolved at least one complaint.
  const withDays = rankings.filter((r) => r.avgResolutionDays !== null);
  const overallAvg =
    withDays.length > 0 ? Math.round((withDays.reduce((sum, r) => sum + (r.avgResolutionDays ?? 0), 0) / withDays.length) * 10) / 10 : null;
  const diff = ranking?.avgResolutionDays != null && overallAvg !== null ? Math.round((ranking.avgResolutionDays - overallAvg) * 10) / 10 : null;

  let insight = a.insightNone;
  if (ranking && diff !== null && overallAvg !== null) {
    const params2 = { diff: formatNumber(Math.abs(diff), loc), avg: formatNumber(overallAvg, loc) };
    insight = Math.abs(diff) < 0.1 ? formatMessage(a.insightSame, params2) : diff < 0 ? formatMessage(a.insightFaster, params2) : formatMessage(a.insightSlower, params2);
  }

  const statusLabel = (s: string) => {
    const meta = STATUS_META[s as ComplaintStatus];
    return isUrdu ? meta.labelUr : meta.labelEn;
  };
  const sortLabels: Record<Sort, string> = { newest: f.sortNewest, affected: f.sortAffected, overdue: f.sortOverdue };
  const complaints = complaintsResult.items;
  const authorityCategories = authority.categories
    .map((id) => SERVER_CATEGORIES.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const authorityName = isUrdu ? authority.nameUr : authority.nameEn;

  // Landing-page copy: only facts from the database (authorities.categories + ranking numbers), nothing invented.
  const categoryText =
    authorityCategories.length > 0
      ? joinList(authorityCategories.map((c) => (isUrdu ? c.labelUr : c.labelEn)), isUrdu)
      : a.categoriesUnknown;
  const introBase = { name: authorityName, short: authority.shortName, categories: categoryText };
  const hasStats = !rankingsResult.unavailable && Boolean(ranking);
  const received = ranking?.totalReceived ?? 0;
  const avgDays = ranking?.avgResolutionDays ?? null;
  const intro = !hasStats
    ? formatMessage(a.introCategoriesOnly, introBase)
    : received === 0
      ? formatMessage(a.introNone, introBase)
      : [
          formatMessage(a.introFull, {
            ...introBase,
            received: formatNumber(received, loc),
            resolved: formatNumber(ranking?.totalResolved ?? 0, loc),
            percent: formatNumber(ranking?.resolvedPercent ?? 0, loc),
          }),
          avgDays !== null ? formatMessage(a.introAvg, { days: formatNumber(avgDays, loc) }) : "",
        ]
          .filter(Boolean)
          .join(" ");
  const faqs = [
    { q: formatMessage(a.faq1Q, introBase), a: formatMessage(a.faq1A, introBase) },
    {
      q: formatMessage(a.faq2Q, introBase),
      a:
        avgDays !== null
          ? formatMessage(a.faq2A, { days: formatNumber(avgDays, loc), resolved: formatNumber(ranking?.totalResolved ?? 0, loc) })
          : a.faq2None,
    },
    { q: formatMessage(a.faq3Q, introBase), a: a.faq3A },
  ];
  const lang = isUrdu ? "ur" : "en";

  return (
    <>
      {/* Structured data: breadcrumb + the authority itself (names only). Nothing is rendered without NEXT_PUBLIC_SITE_URL. */}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: m.nav.home, path: `/${locale}` },
          { name: a.title, path: listUrl },
          { name: authorityName, path: base },
        ])}
      />
      <JsonLd
        data={governmentOrganizationJsonLd(lang, {
          nameEn: authority.nameEn,
          nameUr: authority.nameUr,
          shortName: authority.shortName,
          path: base,
        })}
      />
      {/* ------------------------------------------------------------ Hero */}
      <section className="relative overflow-hidden border-b border-white/8">
        <div className="bg-grid absolute inset-0" aria-hidden="true" />
        <div
          className="bg-glow-neon absolute -top-44 start-1/2 h-[24rem] w-[40rem] -translate-x-1/2 rtl:translate-x-1/2"
          aria-hidden="true"
        />
        <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-9 sm:px-6 sm:py-11 lg:flex-row lg:items-end lg:justify-between lg:gap-12 lg:px-8">
          <div className="flex max-w-3xl flex-col items-start gap-4">
            <Link
              href={listUrl}
              className="link-underline inline-flex items-center gap-2 text-sm font-medium text-ink-2 hover:text-ink motion-safe:animate-fade-up"
            >
              <Icon name="arrow-left" size={16} mirror />
              {a.backToAll}
            </Link>

            <div className="flex items-center gap-4 motion-safe:animate-fade-up" style={{ animationDelay: "60ms" }}>
              <span
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-neon/30 bg-neon/10 font-mono text-lg font-bold text-neon"
                aria-hidden="true"
                dir="ltr"
              >
                {authority.shortName.slice(0, 4)}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {position && (
                  <span className="tracking-overline inline-flex items-center gap-2 rounded-full border border-neon/30 bg-neon/10 px-3.5 py-1.5 text-xs font-semibold text-neon">
                    <Icon name="trophy" size={14} />
                    {formatMessage(a.rankedOf, { rank: formatNumber(position, loc), total: formatNumber(rankings.length, loc) })}
                  </span>
                )}
                {ranking && (
                  <span className="inline-flex items-center rounded-full border border-line px-3 py-1.5 font-mono text-xs text-ink-2">
                    {formatMessage(a.scoreLabel, { score: formatNumber(ranking.score, loc) })}
                  </span>
                )}
              </div>
            </div>

            <h1
              className="text-[clamp(1.75rem,4.5vw,2.75rem)] font-bold leading-[1.15] tracking-tight text-ink motion-safe:animate-fade-up rtl:tracking-normal"
              style={{ animationDelay: "120ms" }}
            >
              {isUrdu ? authority.nameUr : authority.nameEn}
              <span className="ms-3 font-mono text-[0.55em] font-semibold text-ink-3" dir="ltr">
                {authority.shortName}
              </span>
            </h1>

            {authorityCategories.length > 0 && (
              <ul className="flex flex-wrap gap-2 motion-safe:animate-fade-up" style={{ animationDelay: "180ms" }} aria-label={a.filterCategory}>
                {authorityCategories.map((c) => (
                  <li
                    key={c.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink-2"
                  >
                    <span className="text-neon" aria-hidden="true">
                      <CategoryIcon id={c.id} size={14} />
                    </span>
                    {isUrdu ? c.labelUr : c.labelEn}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex w-full flex-col gap-3 motion-safe:animate-fade-up sm:w-auto sm:flex-row" style={{ animationDelay: "240ms" }}>
            <LinkButton href={`/${locale}/rankings`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
              <Icon name="trophy" size={18} />
              {a.rankingsCta}
            </LinkButton>
            <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-6 sm:w-auto">
              <Icon name="plus" size={20} />
              {f.reportCta}
            </LinkButton>
          </div>
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {/* ------------------------------------------------- Intro (real data only) */}
        <section aria-labelledby="authority-intro" className="mb-10 max-w-3xl">
          <h2 id="authority-intro" className="text-xl font-semibold text-ink sm:text-2xl">
            {formatMessage(a.introTitle, introBase)}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{intro}</p>
        </section>

        {/* ------------------------------------------------- Performance */}
        <section aria-labelledby="performance-title" className="mb-12">
          <h2 id="performance-title" className="text-xl font-semibold text-ink sm:text-2xl">
            {a.performanceTitle}
          </h2>
          <p className="mb-5 mt-1.5 text-sm text-ink-2">{a.performanceSub}</p>

          {ranking ? (
            <Reveal>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
                <StatTile icon="file-text" label={a.statReceived} value={<CountUp value={ranking.totalReceived} locale={loc} />} />
                <StatTile icon="clock" label={a.statOpen} value={<CountUp value={ranking.pendingCount} locale={loc} />} />
                <StatTile icon="check-circle" tone="neon" label={a.statResolved} value={<CountUp value={ranking.totalResolved} locale={loc} />} />
                <StatTile
                  icon="target"
                  tone="neon"
                  label={m.rankings.resolved}
                  value={
                    <span dir="ltr">
                      {formatNumber(ranking.resolvedPercent, loc)}%
                    </span>
                  }
                />
                <StatTile
                  icon="alert-triangle"
                  tone={ranking.overdueCount > 0 ? "danger" : "neutral"}
                  label={a.statOverdue}
                  value={<CountUp value={ranking.overdueCount} locale={loc} />}
                />
                <StatTile icon="refresh" label={a.statReopened} value={<CountUp value={ranking.reopenedCount} locale={loc} />} />
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <div className="card-surface flex flex-col gap-3 p-5 sm:p-6">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-ink">{a.resolvedProgress}</h3>
                    <p className="font-mono text-lg font-bold text-neon" dir="ltr">
                      {formatNumber(ranking.resolvedPercent, loc)}%
                    </p>
                  </div>
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full bg-surface-3"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(ranking.resolvedPercent)}
                    aria-label={a.resolvedProgress}
                  >
                    <div
                      className="h-full rounded-full bg-neon transition-[width] duration-700"
                      style={{ width: `${Math.min(100, ranking.resolvedPercent)}%` }}
                    />
                  </div>
                  <p className="text-xs text-ink-3 sm:text-sm">
                    {formatMessage(a.resolvedOf, { resolved: formatNumber(ranking.totalResolved, loc), total: formatNumber(ranking.totalReceived, loc) })}
                  </p>
                </div>

                <div className="card-surface flex items-start gap-4 p-5 sm:p-6">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                    <Icon name="clock" size={20} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-ink">{a.insightTitle}</h3>
                    {ranking.avgResolutionDays !== null && (
                      <p className="mt-1 font-mono text-lg font-bold text-ink">
                        {formatMessage(a.insightDays, { days: formatNumber(ranking.avgResolutionDays, loc) })}
                      </p>
                    )}
                    <p className="mt-2 text-sm leading-relaxed text-ink-2">{insight}</p>
                  </div>
                </div>
              </div>
            </Reveal>
          ) : (
            <p className="card-surface p-5 text-sm text-ink-2">{a.noPerformance}</p>
          )}
        </section>

        {/* ------------------------------------------------- Complaints */}
        <section aria-labelledby="complaints-title">
          <h2 id="complaints-title" className="text-xl font-semibold text-ink sm:text-2xl">
            {a.complaintsTitle}
          </h2>
          <p className="mb-5 mt-1.5 text-sm text-ink-2">{a.complaintsSub}</p>

          <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
            {authorityCategories.length > 1 && (
              <>
                <FilterChips
                  scroll
                  label={a.filterCategory}
                  chips={[
                    { label: f.filterAll, href: href({ category: undefined }), active: !category },
                    ...authorityCategories.map((c) => ({
                      label: isUrdu ? c.labelUr : c.labelEn,
                      href: href({ category: c.id }),
                      active: category === c.id,
                      icon: <CategoryIcon id={c.id} size={16} />,
                    })),
                  ]}
                />
                <div className="h-px bg-line/60" aria-hidden="true" />
              </>
            )}
            <FilterChips
              scroll
              label={a.filterStatus}
              chips={[
                { label: f.filterAll, href: href({ status: undefined }), active: !status },
                ...PUBLIC_STATUSES.map((s) => ({ label: statusLabel(s), href: href({ status: s }), active: status === s })),
              ]}
            />
          </div>

          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3" aria-live="polite">
              {!complaintsResult.unavailable && (
                <p className="text-sm text-ink-2">{formatMessage(m.pagination.results, { count: formatNumber(complaintsResult.total, loc) })}</p>
              )}
              {hasFilters && (
                <Link href={href({ category: undefined, status: undefined })} className="link-underline text-xs font-semibold text-ink-2 hover:text-ink">
                  {a.clearAll}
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

          {complaintsResult.unavailable ? (
            <ServiceUnavailable isUrdu={isUrdu} />
          ) : complaints.length === 0 ? (
            <EmptyState
              icon={<Icon name="inbox" size={28} />}
              title={a.complaintsEmptyTitle}
              message={hasFilters || page > 1 ? a.complaintsEmptyFiltered : a.complaintsEmptyAll}
            >
              {(hasFilters || page > 1) && (
                <LinkButton href={base} variant="outline" className="mt-2 w-full sm:w-auto">
                  {a.clearAll}
                </LinkButton>
              )}
            </EmptyState>
          ) : (
            <>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {complaints.map((complaint, index) => (
                  <li key={complaint.id}>
                    <Reveal delay={(index % 3) * 70} className="h-full">
                      <ComplaintCard complaint={complaint} />
                    </Reveal>
                  </li>
                ))}
              </ul>
              <Pagination
                locale={locale}
                page={complaintsResult.page}
                totalPages={complaintsResult.totalPages}
                hrefForPage={(n) => href({ page: n })}
              />
            </>
          )}
        </section>

        {/* ------------------------------------------------- How to report + FAQ (plain HTML, no FAQ schema) */}
        <section className="mt-14 grid gap-4 border-t border-white/8 pt-10 lg:grid-cols-2" aria-labelledby="authority-how">
          <div className="card-surface flex flex-col gap-3 p-5 sm:p-6">
            <h2 id="authority-how" className="text-base font-semibold text-ink sm:text-lg">
              {formatMessage(a.howTitle, introBase)}
            </h2>
            <p className="text-sm leading-relaxed text-ink-2">{formatMessage(a.howBody, introBase)}</p>
            <div className="mt-1 flex flex-col gap-3 sm:flex-row">
              <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-6 sm:w-auto">
                <Icon name="plus" size={18} />
                {f.reportCta}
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
      </PageContainer>
    </>
  );
}
