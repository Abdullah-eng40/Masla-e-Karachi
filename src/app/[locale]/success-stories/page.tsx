import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp, Reveal } from "@/components/motion";
import { Badge, CategoryIcon, Icon, SafeImage, cn, type IconName } from "@/components/ui";
import { formatMessage, getMessages } from "@/messages";
import { SERVER_CATEGORIES } from "../../_lib/categories";
import { getSuccessStoriesResult, type SuccessStory } from "../../_lib/data";
import { formatNumber, toAppLocale } from "../../_lib/format";
import { buildPageMetadata } from "../../_lib/seo";
import EmptyState from "../../_components/EmptyState";
import FilterChips from "../../_components/FilterChips";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ServiceUnavailable from "../../_components/ServiceUnavailable";

export const dynamic = "force-dynamic";

interface SuccessStoriesPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string }>;
}

// The page has no long description in the message files, so the search-result text is kept here (en / ur).
const DESCRIPTION = {
  en: "Karachi problems that got fixed: public complaints resolved by the responsible authority, with the area, category and how many days it took.",
  ur: "کراچی کے وہ مسائل جو حل ہو گئے: ذمہ دار ادارے کی طرف سے حل ہونے والی عوامی شکایات، علاقے، زمرے اور لگنے والے دنوں کے ساتھ۔",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const lang = locale === "ur" ? "ur" : "en";
  // Canonical is always the clean URL: query variants all point to /{locale}/success-stories.
  return buildPageMetadata({ locale: lang, path: "/success-stories", title: getMessages(locale).successStories.title, description: DESCRIPTION[lang] });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between the report and its resolution, or null when the resolution date is unknown. */
function daysToResolve(story: SuccessStory): number | null {
  if (!story.resolvedAt) return null;
  const diff = new Date(story.resolvedAt).getTime() - new Date(story.createdAt).getTime();
  if (!Number.isFinite(diff)) return null;
  return Math.max(0, Math.round(diff / DAY_MS));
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

/** The "before" and "after" photos side by side. A video-only "before" shows its first frame. */
function StoryMedia({ story, beforeLabel, afterLabel, sizes, priority = false }: { story: SuccessStory; beforeLabel: string; afterLabel: string; sizes: string; priority?: boolean }) {
  const panes = [
    { src: story.photoUrl, video: story.photoUrl ? null : story.videoUrl, label: beforeLabel, after: false },
    { src: story.afterPhotoUrl, video: null, label: afterLabel, after: true },
  ];
  return (
    <div className="grid grid-cols-2 gap-px bg-line">
      {panes.map((pane) => (
        <div key={pane.label} className="relative aspect-[4/3] bg-surface-2">
          {pane.video ? (
            <video src={`${pane.video}#t=0.1`} muted playsInline preload="metadata" aria-label={pane.label} className="h-full w-full bg-black object-cover" />
          ) : pane.src ? (
            <SafeImage src={pane.src} alt={pane.label} fill sizes={sizes} priority={priority} className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-ink-3" aria-hidden="true">
              <Icon name="image" size={28} />
            </div>
          )}
                    <span
            className={cn(
              "absolute start-2.5 top-2.5 rounded-[var(--radius-chip)] px-2.5 py-1 font-mono text-xs font-semibold uppercase",
              pane.after ? "bg-lime text-on-lime" : "bg-bg-deep text-ink"
            )}
          >
            {pane.label}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Page 14: Success Stories - resolved problems shown with their before and after photos. */
export default async function SuccessStoriesPage({ params, searchParams }: SuccessStoriesPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const s = m.successStories;
  const base = `/${locale}/success-stories`;

  const { data: stories, unavailable } = await getSuccessStoriesResult();

  const presentCategories = SERVER_CATEGORIES.filter((c) => stories.some((story) => story.category === c.id));
  const category = presentCategories.some((c) => c.id === query.category) ? query.category : undefined;
  const visible = category ? stories.filter((story) => story.category === category) : stories;

  const daysList = visible.map(daysToResolve).filter((d): d is number => d !== null);
  const avgDays = daysList.length > 0 ? Math.round((daysList.reduce((sum, d) => sum + d, 0) / daysList.length) * 10) / 10 : null;
  const byDepartment = visible.filter((story) => story.resolvedBy === "department").length;

  const categoryLabel = (id: string) => {
    const c = SERVER_CATEGORIES.find((x) => x.id === id);
    return c ? (isUrdu ? c.labelUr : c.labelEn) : id;
  };
  const resolvedInLabel = (story: SuccessStory) => {
    const days = daysToResolve(story);
    if (days === null) return null;
    if (days === 0) return s.resolvedSameDay;
    if (days === 1) return s.resolvedInOne;
    return formatMessage(s.resolvedIn, { days: formatNumber(days, loc) });
  };
  // A fix the community confirmed for a verified helper names the helper (plain text: the card is already a link).
  const creditLabel = (story: SuccessStory) =>
    story.resolvedBy === "department"
      ? formatMessage(s.resolvedByDept, { authority: story.authorityShortName })
      : story.solvedBy
        ? formatMessage(s.resolvedByHelper, { name: isUrdu ? story.solvedBy.nameUr : story.solvedBy.nameEn })
        : s.resolvedByCommunity;

  const [featured, ...others] = visible;

  return (
    <>
      <PageHero
        compact
        eyebrow={s.eyebrow}
        title={m.successStories.title}
        subtitle={m.successStories.subtitle}
        action={
          <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-7 sm:w-auto">
            <Icon name="plus" size={20} />
            {m.feed.reportCta}
          </LinkButton>
        }
      />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : stories.length === 0 ? (
          <EmptyState icon={<Icon name="check-circle" size={28} />} title={s.emptyTitle} message={s.emptyText}>
            <LinkButton href={`/${locale}/feed`} variant="outline" className="mt-2 w-full sm:w-auto">
              {m.feed.title}
            </LinkButton>
          </EmptyState>
        ) : (
          <>
            {/* ------------------------------------------------- Summary */}
            <Reveal>
              <section aria-label={s.statsLabel} className="mb-8 grid gap-3 sm:grid-cols-3 sm:gap-4">
                <StatTile icon="file-text" label={s.statStories} value={<CountUp value={visible.length} locale={loc} />} />
                <StatTile icon="building" label={s.statDept} value={<CountUp value={byDepartment} locale={loc} />} />
                <StatTile
                  icon="clock"
                  tone="neon"
                  label={s.statAvg}
                  value={avgDays === null ? "-" : formatNumber(avgDays, loc)}
                />
              </section>
            </Reveal>

            {presentCategories.length > 1 && (
              <div className="card-surface mb-8 p-4 sm:p-5">
                <FilterChips
                  scroll
                  label={s.filterCategory}
                  chips={[
                    { label: m.feed.filterAll, href: base, active: !category },
                    ...presentCategories.map((c) => ({
                      label: isUrdu ? c.labelUr : c.labelEn,
                      href: `${base}?category=${c.id}`,
                      active: category === c.id,
                      icon: <CategoryIcon id={c.id} size={16} />,
                    })),
                  ]}
                />
              </div>
            )}

            {!featured ? (
              <EmptyState icon={<Icon name="check-circle" size={28} />} title={s.emptyTitle} message={s.emptyFiltered}>
                <LinkButton href={base} variant="outline" className="mt-2 w-full sm:w-auto">
                  {m.feed.clearAll}
                </LinkButton>
              </EmptyState>
            ) : (
              <>
                {/* ------------------------------------------------- Featured */}
                <Reveal>
                  <Link
                    href={`/${locale}/complaint/${featured.id}`}
                    className="card-surface hover-lift group mb-6 grid overflow-hidden border-neon/25 lg:grid-cols-[1.35fr_1fr]"
                  >
                    <StoryMedia
                      story={featured}
                      beforeLabel={m.common.before}
                      afterLabel={m.common.after}
                      sizes="(min-width: 1024px) 480px, 50vw"
                      priority
                    />
                    <div className="flex flex-col justify-center gap-4 p-6 sm:p-8">
                      <p className="tracking-overline inline-flex items-center gap-2 text-xs font-semibold text-neon">
                        <Icon name="star" size={14} />
                        {s.featured}
                      </p>
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                          <CategoryIcon id={featured.category} size={22} />
                        </span>
                        <h2 className="text-xl font-semibold text-ink sm:text-2xl">{categoryLabel(featured.category)}</h2>
                      </div>
                      <p className="flex items-center gap-1.5 text-sm text-ink-2">
                        <Icon name="map-pin" size={16} className="text-ink-3" />
                        {featured.areaName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {resolvedInLabel(featured) && <Badge variant="resolved">{resolvedInLabel(featured)}</Badge>}
                        <Badge variant="neutral">{creditLabel(featured)}</Badge>
                      </div>
                      <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-neon">
                        {s.viewStory}
                        <Icon name="arrow-right" size={16} mirror className="transition-transform duration-200 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                      </span>
                    </div>
                  </Link>
                </Reveal>

                {/* ------------------------------------------------- Grid */}
                {others.length > 0 && (
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {others.map((story, index) => (
                      <li key={story.id}>
                        <Reveal delay={(index % 3) * 70} className="h-full">
                          <Link
                            href={`/${locale}/complaint/${story.id}`}
                            className="card-surface hover-lift group flex h-full flex-col overflow-hidden"
                          >
                            <StoryMedia
                              story={story}
                              beforeLabel={m.common.before}
                              afterLabel={m.common.after}
                              sizes="(min-width: 1024px) 190px, (min-width: 640px) 25vw, 50vw"
                            />
                            <div className="flex flex-1 flex-col gap-3 p-4">
                              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink" aria-hidden="true">
                                  <CategoryIcon id={story.category} size={18} />
                                </span>
                                <span className="truncate">{categoryLabel(story.category)}</span>
                              </div>
                              <p className="flex items-center gap-1.5 text-sm text-ink-2">
                                <Icon name="map-pin" size={15} className="text-ink-3" />
                                <span className="truncate">{story.areaName}</span>
                              </p>
                              <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
                                {resolvedInLabel(story) && <Badge variant="resolved">{resolvedInLabel(story)}</Badge>}
                                <span className="text-xs text-ink-3">{creditLabel(story)}</span>
                              </div>
                            </div>
                          </Link>
                        </Reveal>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {/* ------------------------------------------------- CTA */}
            <Reveal>
              <section className="mt-12 flex flex-col gap-5 card-filled p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                <div className="max-w-xl">
                  <h2 className="text-lg font-semibold text-ink sm:text-xl">{s.ctaTitle}</h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{s.ctaText}</p>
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
