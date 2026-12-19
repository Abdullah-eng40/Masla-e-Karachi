import type { Metadata } from "next";
import Link from "next/link";
import { ComplaintCard } from "@/components/complaint";
import { STATUS_META, type ComplaintStatus } from "@/components/complaint/types";
import { Reveal } from "@/components/motion";
import { CategoryIcon, Icon } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../../_lib/categories";
import { getComplaintPage, PUBLIC_STATUSES } from "../../_lib/data";
import { formatNumber, toAppLocale } from "../../_lib/format";
import { buildPageMetadata } from "../../_lib/seo";
import EmptyState from "../../_components/EmptyState";
import FilterChips from "../../_components/FilterChips";
import LinkButton from "../../_components/LinkButton";
import PageHero from "../../_components/PageHero";
import PageContainer from "../../_components/PageContainer";
import Pagination from "../../_components/Pagination";
import SearchBox from "../../_components/SearchBox";
import ServiceUnavailable from "../../_components/ServiceUnavailable";
import SortTabs from "./SortTabs";

export const dynamic = "force-dynamic";

interface FeedPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string; status?: string; sort?: string; q?: string; page?: string }>;
}

export async function generateMetadata({ params, searchParams }: Pick<FeedPageProps, "params" | "searchParams">): Promise<Metadata> {
  const { locale } = await params;
  const query = (await searchParams) ?? {};
  const appLocale = locale === "ur" ? "ur" : "en";
  const m = getMessages(locale).feed;
  const meta = buildPageMetadata({ locale: appLocale, path: "/feed", title: m.title, description: m.subtitle });

  // ?sort= variants show the same complaints in another order: keep them out of the index (links are still followed)
  // and point the canonical to the clean URL (buildPageMetadata already does that).
  if (query.sort !== undefined) return { ...meta, robots: { index: false, follow: true } };

  // Filter / search variants keep the clean canonical (unchanged behaviour); only the plain list is paginated.
  const filtered = Boolean(query.category || query.status || (typeof query.q === "string" && query.q.trim()));
  const page = Math.max(Number.parseInt(typeof query.page === "string" ? query.page : "1", 10) || 1, 1);
  const canonical = meta.alternates?.canonical;
  if (filtered || page < 2 || typeof canonical !== "string") return meta;

  // Page 2+ is indexable with a self-referencing canonical that contains ONLY ?page=N (hreflang follows the same page).
  const withPage = (url: string) => `${url}?page=${page}`;
  const languages = Object.fromEntries(
    Object.entries(meta.alternates?.languages ?? {}).map(([lang, url]) => [lang, typeof url === "string" ? withPage(url) : url]),
  );
  return {
    ...meta,
    alternates: { canonical: withPage(canonical), languages },
    openGraph: { ...meta.openGraph, url: withPage(canonical) },
  };
}

const SORTS = ["newest", "affected", "overdue"] as const;
type Sort = (typeof SORTS)[number];

/** Page 3: Feed - every public complaint, filterable by category, status and sort order. */
export default async function FeedPage({ params, searchParams }: FeedPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const f = m.feed;
  const base = `/${locale}/feed`;

  const category = SERVER_CATEGORIES.some((c) => c.id === query.category) ? query.category : undefined;
  const status = query.status && PUBLIC_STATUSES.includes(query.status) ? query.status : undefined;
  const sort: Sort = (SORTS as readonly string[]).includes(query.sort ?? "") ? (query.sort as Sort) : "newest";

  const search = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const page = Math.max(Number.parseInt(query.page ?? "1", 10) || 1, 1);

  // Builds a feed URL. Changing a filter/search/sort always goes back to page 1.
  const href = (next: { category?: string; status?: string; sort?: string; q?: string; page?: number }) => {
    const merged = {
      category,
      status,
      sort: sort === "newest" ? undefined : sort,
      q: search || undefined,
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

  const loc = toAppLocale(locale);
  const result = await getComplaintPage({ category, status, sort, search, page });
  const complaints = result.items;

  const sortLabels: Record<Sort, string> = {
    newest: f.sortNewest,
    affected: f.sortAffected,
    overdue: f.sortOverdue,
  };
  const statusLabel = (s: string) => {
    const meta = STATUS_META[s as ComplaintStatus];
    return isUrdu ? meta.labelUr : meta.labelEn;
  };

  const activeCategory = SERVER_CATEGORIES.find((c) => c.id === category);
  const activeFilters = [
    ...(activeCategory
      ? [{ key: "category", label: isUrdu ? activeCategory.labelUr : activeCategory.labelEn, href: href({ category: undefined }) }]
      : []),
    ...(status ? [{ key: "status", label: statusLabel(status), href: href({ status: undefined }) }] : []),
    ...(search ? [{ key: "q", label: `\u201c${search}\u201d`, href: href({ q: undefined }) }] : []),
  ];
  const hasFilters = activeFilters.length > 0;
  const clearAllHref = href({ category: undefined, status: undefined, q: undefined });

  return (
    <>
      {/* ------------------------------------------------------------ Header */}
      <PageHero
        eyebrow={f.eyebrow}
        title={f.title}
        subtitle={f.subtitle}
        action={
          <LinkButton href={`/${locale}/report`} size="lg" className="w-full sm:w-auto">
            <Icon name="plus" size={20} />
            {f.reportCta}
          </LinkButton>
        }
      />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {/* ----------------------------------------------------------- Toolbar */}
        <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
          <SearchBox
            locale={locale}
            action={base}
            value={search}
            hidden={{ category, status, sort: sort === "newest" ? undefined : sort }}
            clearHref={href({ q: undefined })}
          />
          <div className="h-px bg-[var(--hairline)]" aria-hidden="true" />
          <FilterChips
            scroll
            label={f.filterCategory}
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
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <span className="eyebrow sm:w-20 sm:shrink-0">{f.filterStatus}</span>
            <SortTabs
              label={f.filterStatus}
              options={[
                { label: f.filterAll, href: href({ status: undefined }), active: !status },
                ...PUBLIC_STATUSES.map((st) => ({ label: statusLabel(st), href: href({ status: st }), active: status === st })),
              ]}
            />
          </div>
        </div>

        {/* ------------------------------------------------- Results bar */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2" aria-live="polite">
            {!result.unavailable && (
              <p className="me-1 text-sm text-ink-2">
                {search ? formatMessage(f.searchResults, { query: search }) : formatMessage(m.pagination.results, { count: formatNumber(result.total, loc) })}
                {search && (
                  <span className="ms-2 font-mono text-ink tabular">{formatNumber(result.total, loc)}</span>
                )}
              </p>
            )}
            {activeFilters.map((chip) => (
              <Link
                key={chip.key}
                href={chip.href}
                aria-label={`${f.removeFilter}: ${chip.label}`}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-chip)] border border-ink bg-ink ps-3 pe-2 text-xs font-semibold text-bg transition-colors duration-200 hover:bg-ink-2"
              >
                {chip.label}
                <Icon name="close" size={14} />
              </Link>
            ))}
            {hasFilters && (
              <Link href={clearAllHref} className="link-underline text-xs font-semibold text-ink-2 hover:text-ink">
                {f.clearAll}
              </Link>
            )}
          </div>
          <SortTabs
            label={f.sortLabel}
            options={SORTS.map((s) => ({
              label: sortLabels[s],
              href: href({ sort: s === "newest" ? undefined : s }),
              active: sort === s,
            }))}
          />
        </div>

        {/* ----------------------------------------------------------- List */}
        {result.unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : complaints.length === 0 ? (
          <EmptyState
            icon={<Icon name="search" size={28} />}
            title={f.emptyTitle}
            message={hasFilters || page > 1 ? f.emptyFiltered : f.emptyAll}
          >
            <div className="mt-2 flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
              {hasFilters && (
                <LinkButton href={clearAllHref} variant="outline" className="w-full sm:w-auto">
                  {f.clearAll}
                </LinkButton>
              )}
              {page > 1 && (
                <LinkButton href={href({ page: 1 })} variant="outline" className="w-full sm:w-auto">
                  {m.pagination.backToFirst}
                </LinkButton>
              )}
              <LinkButton href={`/${locale}/report`} className="w-full sm:w-auto">
                <Icon name="plus" size={18} />
                {f.reportCta}
              </LinkButton>
            </div>
          </EmptyState>
        ) : (
          <>
            {/* h1 (page title) -> h2 (results) -> h3 (complaint cards): no skipped level. */}
            <h2 className="sr-only">{formatMessage(m.pagination.results, { count: formatNumber(result.total, loc) })}</h2>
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
              page={result.page}
              totalPages={result.totalPages}
              hrefForPage={(n) => href({ page: n })}
            />
          </>
        )}
      </PageContainer>
    </>
  );
}
