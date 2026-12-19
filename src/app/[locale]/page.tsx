import { existsSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import type { ReactNode } from "react";
import { ComplaintCard } from "@/components/complaint";
import { STATUS_META, getCategoryLabel } from "@/components/complaint/types";
import HeroMap from "@/components/home/HeroMap";
import LiveTicker from "@/components/home/LiveTicker";
import PartnerLogo from "@/components/layout/PartnerLogo";
import { CountUp, Reveal } from "@/components/motion";
import { Badge, Icon, SafeImage, cn } from "@/components/ui";
import { getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../_lib/categories";
import {
  getComplaintPage,
  getHomeStats,
  getRankingsResult,
  getTopAreas,
  type ComplaintPage,
  type DataResult,
  type HomeStats,
} from "../_lib/data";
import type { AuthorityRanking } from "@/lib/ranking";
import { formatNumber, toAppLocale } from "../_lib/format";
import { buildPageMetadata } from "../_lib/seo";
import EmptyState from "../_components/EmptyState";
import LinkButton from "../_components/LinkButton";
import ServiceUnavailable from "../_components/ServiceUnavailable";

// Home reads no cookies and no searchParams, so it is a static page that Next.js rebuilds at most once a minute
// per language (the route table shows "1m"). Counters and the list stay fresh enough.
export const revalidate = 60;

// The night-time hero photo is optional: it is only requested when the file really exists in public/images/hero/.
const HERO_PHOTO_EXISTS = existsSync(path.join(process.cwd(), "public", "images", "hero", "karachi-night.webp"));

// Both languages (/en and /ur) show the same numbers. The data below is cached once and shared, so a rebuild of
// /en and a rebuild of /ur cost ONE round of database queries instead of two. Each piece is cached on its own,
// so one slow table cannot take the others down with it.
// A failed database answer is NEVER stored: each cached function throws when its data is "unavailable" (or, for
// the area list which has no marker, when it is empty), unstable_cache stores nothing for a throw, and the next
// rebuild asks the database again. So a failure can live at most until the next rebuild (60 s), never longer.
const HOME_DATA_REVALIDATE_SECONDS = 60;

const cachedHomeStats = unstable_cache(
  async () => {
    const stats = await getHomeStats();
    if (stats.unavailable) throw new Error("home stats unavailable");
    return stats;
  },
  ["home-stats"],
  { revalidate: HOME_DATA_REVALIDATE_SECONDS }
);

const cachedLatestComplaints = unstable_cache(
  async () => {
    const page = await getComplaintPage({ limit: 6, page: 1 });
    if (page.unavailable) throw new Error("latest complaints unavailable");
    return page;
  },
  ["home-latest-complaints"],
  { revalidate: HOME_DATA_REVALIDATE_SECONDS }
);

const cachedTopAreas = unstable_cache(
  async () => {
    const areas = await getTopAreas(8);
    // getTopAreas has no "unavailable" marker: an empty list may be a failure, so it is not stored.
    if (areas.length === 0) throw new Error("top areas empty or unavailable");
    return areas;
  },
  ["home-top-areas"],
  { revalidate: HOME_DATA_REVALIDATE_SECONDS }
);

const cachedHomeRankings = unstable_cache(
  async () => {
    const result = await getRankingsResult("all");
    if (result.unavailable) throw new Error("rankings unavailable");
    return result.data;
  },
  ["home-rankings-all"],
  { revalidate: HOME_DATA_REVALIDATE_SECONDS }
);

/** Runs a cached read; a "not stored" throw becomes the safe fallback (with its `unavailable` marker). */
async function readCached<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read();
  } catch {
    return fallback;
  }
}

async function loadHomeData() {
  const failedPage: ComplaintPage = { items: [], total: 0, page: 1, pageSize: 6, totalPages: 0, unavailable: true };
  const failedStats: HomeStats = { reported: 0, resolved: 0, unavailable: true };
  const failedRankings: DataResult<AuthorityRanking[]> = { data: [], unavailable: true };
  return Promise.all([
    readCached(() => cachedHomeStats(), failedStats),
    readCached(() => cachedLatestComplaints(), failedPage),
    readCached(() => cachedTopAreas(), [] as { name: string; count: number }[]),
    readCached(async () => ({ data: await cachedHomeRankings(), unavailable: false }), failedRankings),
  ]);
}

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

// Home page title (under 60 characters) and description (150-160 English / 70-160 Urdu characters).
// The Urdu text is written for Urdu readers, not translated word for word.
const HOME_SEO = {
  en: {
    title: "Masla-e-Karachi: Report Karachi Civic Problems",
    description:
      "Masla batao, hisaab lo. Report Karachi civic complaints anonymously and see whether KMC, water, electricity, gas or road authorities act, with photo proof.",
  },
  ur: {
    title: "مسئلہ اے کراچی: شہری مسائل بغیر نام رپورٹ کریں",
    description:
      "کراچی میں پانی، بجلی، گیس، سڑک یا صفائی کا مسئلہ ہو تو تصویر کے ساتھ بغیر نام رپورٹ کریں، اور دیکھیں کہ کے ایم سی اور دوسرے ادارے کیا کرتے ہیں۔",
  },
} as const;

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  const lang = locale === "ur" ? "ur" : "en";
  return buildPageMetadata({ locale: lang, path: "", titleAbsolute: true, ...HOME_SEO[lang] });
}

const SECTION = "mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8";

/** Files for the category tiles (public/images/categories/<file>.webp). A missing file just shows the icon tile. */
const CATEGORY_IMAGE: Record<string, string> = {
  gutter_sewerage: "sewerage",
  road_pothole: "road",
  garbage: "garbage",
  water_supply: "water",
  electricity: "electricity",
  gas: "gas",
  street_light: "streetlight",
  sensitive_activity: "sensitive",
};

function SectionHeader({
  overline,
  title,
  subtitle,
  action,
}: {
  overline?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-12">
      <div className="max-w-2xl">
        {overline && <p className="eyebrow mb-3">{overline}</p>}
        <h2>{title}</h2>
        {subtitle && <p className="mt-3 text-sm leading-relaxed text-ink-2 sm:text-base">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** One big number with its label. No icon box: the numeral is the design. `accent` is the single lime number of the section. */
function Stat({ value, label, accent = false }: { value: ReactNode; label: string; accent?: boolean }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-5">
      <p className={cn("numeral text-[clamp(3.25rem,8vw,6rem)]", accent ? "text-neon" : "text-ink")}>{value}</p>
      <p className="eyebrow">{label}</p>
    </div>
  );
}

/** Splits a headline into its sentences so each one can arrive as its own line. */
function headlineLines(title: string): string[] {
  return title.split(/(?<=[.!?۔])\s+/).filter(Boolean);
}

/** Page 1: Home - hero, live strip, numbers, how it works, categories, latest complaints, scorecard and privacy. */
export default async function HomePage({ params }: HomePageProps) {
  const { locale } = await params;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const h = m.home;
  const partner = m.partner;
  const base = `/${locale}`;

  const [stats, latestPage, areas, rankingResult] = await loadHomeData();
  const latest = latestPage.items;
  const topRanked = [...rankingResult.data].sort((a, b) => b.score - a.score).slice(0, 5);
  const resolvedShare = !stats.unavailable && stats.reported > 0 ? Math.round((stats.resolved / stats.reported) * 100) : null;

  const steps: { title: string; text: string }[] = [
    { title: h.stepTitle1, text: h.step1 },
    { title: h.stepTitle2, text: h.step2 },
    { title: h.stepTitle3, text: h.stepProof },
    { title: h.stepTitle4, text: h.step3 },
  ];

  const statusLabel = (key: keyof typeof STATUS_META) => (isUrdu ? STATUS_META[key].labelUr : STATUS_META[key].labelEn);

  // Ticker: public reports only, and never the sensitive category (its area is not shown publicly).
  const tickerItems = latest
    .filter((complaint) => complaint.category !== "sensitive_activity")
    .map((complaint) => ({
      id: complaint.id,
      category: getCategoryLabel(complaint.category, isUrdu ? "ur" : "en"),
      area: complaint.areaName,
      status: statusLabel(complaint.status),
    }));

  const lines = headlineLines(h.heroTitle);

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className="hero-fit relative flex items-center overflow-hidden border-b border-[var(--hairline)]">
        {/* Night-time Karachi picture (IMG-HERO-BG). Optional: while the file is missing the hero is simply the dark page with its grid.
            The fade keeps the left side calm for the headline. Not shown on the Light theme (a dark picture would fight the text). */}
        {HERO_PHOTO_EXISTS ? (
          <div className="hide-in-light pointer-events-none absolute inset-0" aria-hidden="true">
            <SafeImage
              src="/images/hero/karachi-night.webp"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-center opacity-70 rtl:-scale-x-100"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/80 to-bg/10 rtl:bg-gradient-to-l" />
            <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-bg to-transparent" />
          </div>
        ) : null}
        <div className="bg-grid absolute inset-0" aria-hidden="true" />

        <div className="hero-inner relative mx-auto grid w-full max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.3fr_0.7fr] lg:gap-16 lg:px-8">
          <div className="hero-copy flex flex-col items-start gap-6">
            <p className="eyebrow flex items-center gap-3 motion-safe:animate-fade-up">
              <span className="h-px w-8 bg-ink-3" aria-hidden="true" />
              {h.eyebrow}
            </p>

            <h1 className="hero-title font-extrabold text-ink">
              {lines.map((line, index) => (
                <span key={line} className="hero-line block">
                  <span className="block" style={{ "--d": `${120 + index * 160}ms` } as React.CSSProperties}>
                    {line}
                  </span>
                </span>
              ))}
            </h1>

            <p
              className="max-w-xl text-base leading-relaxed text-ink-2 motion-safe:animate-fade-up sm:text-lg"
              style={{ animationDelay: "420ms" }}
            >
              {h.heroSubtitle}
            </p>

            <div
              className="flex w-full flex-col gap-3 motion-safe:animate-fade-up sm:w-auto sm:flex-row"
              style={{ animationDelay: "520ms" }}
            >
              <LinkButton href={`${base}/report`} size="lg">
                <Icon name="plus" size={20} />
                {h.reportButton}
                <Icon name="arrow-right" size={18} mirror data-arrow />
              </LinkButton>
              <LinkButton href={`${base}/track`} variant="outline" size="lg">
                <Icon name="search" size={20} />
                {h.trackButton}
              </LinkButton>
            </div>

            <div className="flex flex-col gap-2 motion-safe:animate-fade-up" style={{ animationDelay: "620ms" }}>
              <p className="flex items-center gap-2 text-sm text-ink-2">
                <Icon name="user-off" size={18} className="shrink-0 text-neon" />
                {h.trustLine}
              </p>
              <p className="flex items-center gap-2 text-xs text-ink-3">
                <Icon name="phone" size={16} className="shrink-0" />
                {h.emergencyNote}
              </p>
            </div>
          </div>

          <div className="hero-map-fit mx-auto w-full motion-safe:animate-fade-up" style={{ animationDelay: "300ms" }}>
            <HeroMap
              caption={h.heroMapLabel}
              labels={{ pending: statusLabel("published"), inProgress: statusLabel("in_progress"), resolved: statusLabel("resolved_department") }}
            />
          </div>
        </div>
      </section>

      <LiveTicker items={tickerItems} label={h.latest} base={base} />

      {/* ---------------------------------------------------------------- Stats */}
      <section className={cn(SECTION, "py-12 sm:py-16")} aria-label={h.statsTitle}>
        <Reveal>
          <div className="grid gap-8 sm:grid-cols-3 sm:gap-10">
            <Stat label={h.reportedCount} value={stats.unavailable ? "—" : <CountUp value={stats.reported} locale={loc} />} />
            <Stat label={h.resolvedCount} value={stats.unavailable ? "—" : <CountUp value={stats.resolved} locale={loc} />} />
            <Stat
              accent
              label={h.statResolvedShare}
              value={
                resolvedShare === null ? (
                  "—"
                ) : (
                  <span dir="ltr">
                    <CountUp value={resolvedShare} locale={loc} />%
                  </span>
                )
              }
            />
          </div>
        </Reveal>
      </section>

      {/* --------------------------------------------------------- How it works */}
      <section className="border-y border-[var(--hairline)] bg-surface-1">
        <div className={SECTION}>
          <Reveal>
            <SectionHeader title={h.howItWorks} subtitle={h.howItWorksSub} />
          </Reveal>
          <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.title}>
                <Reveal index={index} className="h-full">
                  <div className="flex h-full flex-col gap-4 border-t border-line pt-5">
                    <span className="numeral text-[clamp(3rem,6vw,4.5rem)] text-ink-3" dir="ltr" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3>{step.title}</h3>
                    <p className="text-sm leading-relaxed text-ink-2">{step.text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------------ Categories */}
      <section className={SECTION}>
        <Reveal>
          <SectionHeader title={h.categoriesTitle} subtitle={h.categoriesSub} />
        </Reveal>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {SERVER_CATEGORIES.map((category, index) => {
            const sensitive = category.id === "sensitive_activity";
            const file = CATEGORY_IMAGE[category.id];
            return (
              <li key={category.id}>
                <Reveal index={index % 4} className="h-full">
                  <Link
                    href={`${base}/feed?category=${category.id}`}
                    className="cat-card group relative flex aspect-[4/5] h-full min-h-44 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--card-border)] bg-surface-1 sm:aspect-[4/3]"
                  >
                    {/* Picture (IMG-CAT-*). A missing file leaves a calm grid panel: no icon, so the real photo can simply replace it. */}
                    <span className="relative block flex-1 overflow-hidden bg-surface-2" aria-hidden="true">
                      <span className="bg-grid absolute inset-0" />
                      {file && (
                        <SafeImage
                          src={`/images/categories/${file}.webp`}
                          alt=""
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                          className="cat-card-img object-cover"
                        />
                      )}
                      <span className="cat-card-sheen" />
                      <span className="absolute start-3 top-3 rounded-[var(--radius-chip)] bg-bg px-2 py-1 font-mono text-xs font-semibold text-ink">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                    </span>
                    <span className="relative flex items-center justify-between gap-3 border-t border-[var(--hairline)] bg-surface-1 px-4 py-3">
                      <span className={cn("text-sm font-semibold sm:text-base", sensitive ? "text-warn" : "text-ink")}>
                        {isUrdu ? category.labelUr : category.labelEn}
                      </span>
                      <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--card-border-hover)] text-ink">
                        <span className="cat-card-fill absolute inset-0 rounded-full bg-lime" />
                        <Icon name="arrow-right" size={16} mirror className="cat-card-arrow relative group-hover:text-on-lime" />
                      </span>
                    </span>
                  </Link>
                </Reveal>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ------------------------------------------------------ Latest complaints */}
      <section className="border-t border-[var(--hairline)] bg-surface-1">
        <div className={SECTION}>
          <Reveal>
            <SectionHeader
              title={h.latest}
              subtitle={h.latestSub}
              action={
                <Link href={`${base}/feed`} className="link-underline inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
                  {m.common.seeAll}
                  <Icon name="arrow-right" size={16} mirror />
                </Link>
              }
            />
          </Reveal>
          {latestPage.unavailable ? (
            <ServiceUnavailable isUrdu={isUrdu} />
          ) : latest.length === 0 ? (
            <EmptyState illustration="no-data" icon={<Icon name="megaphone" size={28} />} title={h.emptyTitle} message={h.emptyBody}>
              <LinkButton href={`${base}/report`}>{h.reportButton}</LinkButton>
            </EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {latest.map((complaint, index) => (
                <li key={complaint.id}>
                  <Reveal index={index % 3} className="h-full">
                    <ComplaintCard complaint={complaint} />
                  </Reveal>
                </li>
              ))}
            </ul>
          )}

          {areas.length > 0 && (
            <div className="mt-14">
              <h3 className="eyebrow mb-4 font-display">{h.areasTitle}</h3>
              <div className="flex flex-wrap gap-2">
                {areas.map((area) => (
                  <Link
                    key={area.name}
                    href={`${base}/areas/${encodeURIComponent(area.name)}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-button)] border border-line px-4 text-sm text-ink-2 transition-colors duration-200 hover:border-ink hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon"
                  >
                    <Icon name="map-pin" size={15} />
                    {area.name}
                    <span className="font-mono text-xs text-ink-3">{formatNumber(area.count, loc)}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* -------------------------------------------------------------- Scorecard */}
      <section className={SECTION}>
        <Reveal>
          <SectionHeader
            title={h.rankingsTitle}
            subtitle={h.rankingsSub}
            action={
              <Link href={`${base}/rankings`} className="link-underline inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
                {h.rankingsCta}
                <Icon name="arrow-right" size={16} mirror />
              </Link>
            }
          />
        </Reveal>

        {topRanked.length === 0 ? (
          <Reveal>
            <Link href={`${base}/rankings`} className="card-surface hover-lift flex items-center justify-between gap-4 p-5">
              <span className="flex items-center gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-input)] border border-line text-ink" aria-hidden="true">
                  <Icon name="trophy" size={22} />
                </span>
                <span className="text-base font-semibold text-ink">{h.rankingsCta}</span>
              </span>
              <Icon name="arrow-right" size={18} mirror className="text-ink" />
            </Link>
          </Reveal>
        ) : (
          <Reveal>
            <ol className="card-surface divide-y divide-line/60 overflow-hidden">
              {topRanked.map((r, index) => (
                <li key={r.authorityId}>
                  <Link
                    href={`${base}/authorities`}
                    className="grid grid-cols-[2.75rem_1fr] items-center gap-x-4 gap-y-3 p-4 transition-colors duration-200 hover:bg-surface-2 sm:grid-cols-[3rem_minmax(0,1.2fr)_minmax(0,1fr)_6rem_6rem] sm:px-6"
                  >
                    <span className={cn("numeral text-3xl", index === 0 ? "text-neon" : "text-ink-3")} dir="ltr">
                      {index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink sm:text-base">{isUrdu ? r.nameUr : r.nameEn}</span>
                      <span className="eyebrow block" dir="ltr">
                        {r.shortName}
                      </span>
                    </span>
                    <span className="col-span-2 flex items-center gap-3 sm:col-span-1">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" role="presentation">
                        <span
                          className="block h-full rounded-full bg-ink"
                          style={{ width: `${Math.min(100, Math.max(0, Math.round(r.resolvedPercent)))}%` }}
                        />
                      </span>
                      <span className="w-12 text-end font-mono text-sm font-semibold text-ink" dir="ltr">
                        {Math.round(r.resolvedPercent)}%
                      </span>
                    </span>
                    <span className="hidden text-end sm:block">
                      <span className="block font-mono text-sm font-semibold text-ink" dir="ltr">
                        {r.avgResolutionDays === null ? "—" : formatNumber(Math.round(r.avgResolutionDays), loc)}
                      </span>
                      <span className="block text-xs text-ink-3">{h.rankingDays}</span>
                    </span>
                    <span className="hidden text-end sm:block">
                      <span className="block font-mono text-sm font-semibold text-ink" dir="ltr">
                        {formatNumber(r.pendingCount, loc)}
                      </span>
                      <span className="block text-xs text-ink-3">{h.rankingPending}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </Reveal>
        )}
      </section>

      {/* ---------------------------------------------------------------- Privacy */}
      <section className={cn(SECTION, "pt-0 sm:pt-0")}>
        <Reveal>
          <div className="card-filled rounded-[var(--radius-panel)] p-6 sm:p-10">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-10">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-card)] border border-line bg-bg text-ink" aria-hidden="true">
                <Icon name="shield-check" size={30} />
              </span>
              <div className="flex-1">
                <h2>{h.privacyTitle}</h2>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">{h.privacyBody}</p>
              </div>
              <LinkButton href={`${base}/privacy`} variant="outline" className="w-full sm:w-auto">
                {h.privacyCta}
                <Icon name="arrow-right" size={16} mirror data-arrow />
              </LinkButton>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ------------------------------------------------------------ Closing CTA */}
      <section className={cn(SECTION, "pt-0 sm:pt-0")}>
        <Reveal>
          <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-[var(--card-border)] bg-surface-1 px-6 py-16 sm:px-12 sm:py-24">
            <div className="bg-grid absolute inset-0 opacity-60" aria-hidden="true" />
            <div className="relative flex max-w-3xl flex-col items-start gap-6">
              <h2 className="text-[length:var(--text-display)] leading-[0.98]">{h.ctaTitle}</h2>
              <p className="max-w-xl text-sm leading-relaxed text-ink-2 sm:text-base">{h.ctaBody}</p>
              <LinkButton href={`${base}/report`} size="lg" className="mt-2 w-full sm:w-auto">
                <Icon name="plus" size={20} />
                {h.reportButton}
                <Icon name="arrow-right" size={18} mirror data-arrow />
              </LinkButton>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ------------------------------------------------------- Partner strip */}
      <section className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 lg:px-8" aria-label={partner.name}>
        <Reveal>
          <div className="flex flex-col items-center justify-center gap-6 border-t border-[var(--hairline)] pt-8 sm:flex-row sm:gap-8">
            <Link
              href={`${base}/app`}
              className="card-surface group flex min-h-11 w-full max-w-sm items-center gap-3 px-4 py-3 transition-colors hover:border-[var(--card-border-hover)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon sm:w-auto"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border border-line text-ink">
                <Icon name="phone" size={18} />
              </span>
              <span className="text-sm font-semibold text-ink">{m.footer.mobileApp}</span>
              <Badge variant="neutral" dot={false} className="shrink-0">
                {m.app.eyebrow}
              </Badge>
              <Icon
                name="arrow-right"
                size={16}
                mirror
                className="ms-auto text-ink motion-safe:transition-transform motion-safe:group-hover:translate-x-1 motion-safe:rtl:group-hover:-translate-x-1"
              />
            </Link>
            <div className="h-px w-full max-w-sm bg-[var(--hairline)] sm:hidden" aria-hidden="true" />
            <div className="hidden h-10 w-px bg-[var(--hairline)] sm:block" aria-hidden="true" />
            <div className="flex items-center justify-center gap-3">
              <span className="text-xs text-ink-3 sm:text-sm">{partner.label}</span>
              <PartnerLogo size="md" alt={partner.alt} />
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
