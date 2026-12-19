import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion";
import { CategoryIcon, Icon } from "@/components/ui";
import { getCategoryLabel } from "@/components/complaint/types";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../../_lib/seo";
import { getHelperProfileResult } from "../../../_lib/data";
import { formatDate, formatNumber, toAppLocale } from "../../../_lib/format";
import EmptyState from "../../../_components/EmptyState";
import PageContainer from "../../../_components/PageContainer";
import PageHero from "../../../_components/PageHero";
import ServiceUnavailable from "../../../_components/ServiceUnavailable";

export const dynamic = "force-dynamic";

interface HelperProfilePageProps {
  params: Promise<{ locale: string; slug: string }>;
}

export async function generateMetadata({ params }: HelperProfilePageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const { data } = await getHelperProfileResult(slug);
  const m = getMessages(locale);
  const lang = locale === "ur" ? "ur" : "en";
  // Unknown, unverified, switched-off helper (or a database error): a plain title, noindex, no canonical.
  if (!data) return { title: m.helpers.title, robots: { index: false, follow: false } };

  const name = (lang === "ur" ? data.helper.nameUr : data.helper.nameEn).trim();
  const typeLabel = (m.helperType as Record<string, string>)[data.helper.helperType] ?? data.helper.helperType;
  // Only public facts: the verified name, the type and the number of community-confirmed fixes. No ids or tokens.
  const description =
    lang === "ur"
      ? `${name} (${typeLabel}): کراچی میں کمیونٹی کے تصدیق شدہ ${data.solvedCount} مسائل کے حل۔`
      : `${name} (${typeLabel}): ${data.solvedCount} problems in Karachi fixed and confirmed by the community.`;
  // At most 60 characters before the template suffix; a very long name is cut so the title never overflows.
  const suffix = ` | ${m.helpers.title}`;
  const shortName = name.length > 60 - suffix.length ? `${name.slice(0, 60 - suffix.length - 1).trimEnd()}…` : name;
  return buildPageMetadata({ locale: lang, path: `/helpers/${slug}`, title: `${shortName}${suffix}`, description });
}

/**
 * Public helper profile: verified name, type, counts and the last 20 fixes the community confirmed.
 * Never a phone number, e-mail, id or token. Sensitive complaints and merged duplicates are never listed.
 */
export default async function HelperProfilePage({ params }: HelperProfilePageProps) {
  const { locale, slug } = await params;
  const isUrdu = locale === "ur";
  const loc = toAppLocale(locale);
  const m = getMessages(locale);
  const h = m.helpers;

  const { data: profile, unavailable } = await getHelperProfileResult(slug);
  if (!unavailable && !profile) notFound();

  if (unavailable || !profile) {
    return (
      <>
        <PageHero compact eyebrow={h.eyebrow} title={h.title} />
        <PageContainer className="py-8 sm:py-10 lg:py-12">
          <ServiceUnavailable isUrdu={isUrdu} />
        </PageContainer>
      </>
    );
  }

  const { helper, solved, solvedCount, rejectedCount } = profile;
  const name = isUrdu ? helper.nameUr : helper.nameEn;
  const typeLabel = (m.helperType as Record<string, string>)[helper.helperType] ?? helper.helperType;

  return (
    <>
      <PageHero compact eyebrow={typeLabel} title={name} subtitle={helper.isNew ? h.newBadge : undefined} />

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <Link
          href={`/${locale}/helpers`}
          className="link-underline mb-6 inline-flex w-fit items-center gap-2 text-sm font-medium text-ink-2 transition-colors hover:text-neon"
        >
          <Icon name="arrow-left" size={16} mirror />
          {h.title}
        </Link>

        <Reveal>
          <section className="mb-10 grid gap-3 sm:grid-cols-2 sm:gap-4">
            <div className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                <Icon name="check-circle" size={20} />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-2xl font-bold leading-none text-neon sm:text-3xl">{formatNumber(solvedCount, loc)}</p>
                <p className="mt-2 text-xs text-ink-2 sm:text-sm">{h.profileSolved}</p>
              </div>
            </div>
            <div className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink-2" aria-hidden="true">
                <Icon name="alert-triangle" size={20} />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-2xl font-bold leading-none text-ink sm:text-3xl">{formatNumber(rejectedCount, loc)}</p>
                <p className="mt-2 text-xs text-ink-2 sm:text-sm">{h.profileRejected}</p>
              </div>
            </div>
          </section>
        </Reveal>

        <section aria-labelledby="recent-title">
          <h2 id="recent-title" className="mb-5 text-xl font-semibold text-ink sm:text-2xl">
            {h.profileRecent}
          </h2>
          {solved.length === 0 ? (
            <EmptyState icon={<Icon name="check-circle" size={28} />} message={h.profileEmpty} />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {solved.map((item, index) => (
                <li key={item.id}>
                  <Reveal delay={(index % 4) * 50} className="h-full">
                    <Link
                      href={`/${locale}/complaint/${encodeURIComponent(item.id)}`}
                      className="card-surface hover-lift flex h-full flex-col gap-3 p-4 sm:p-5"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-ink" aria-hidden="true">
                          <CategoryIcon id={item.category} size={18} />
                        </span>
                        <span className="min-w-0 truncate font-semibold text-ink">{getCategoryLabel(item.category, loc)}</span>
                      </div>
                      {item.description.trim() !== "" && <p className="line-clamp-2 text-sm leading-relaxed text-ink-2">{item.description}</p>}
                      <p className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="map-pin" size={14} />
                          {item.areaName}
                          {item.townName ? ` · ${item.townName}` : ""}
                        </span>
                        {item.resolvedAt && (
                          <span className="inline-flex items-center gap-1.5 tabular">
                            <Icon name="clock" size={14} />
                            {formatDate(item.resolvedAt, loc)}
                          </span>
                        )}
                      </p>
                    </Link>
                  </Reveal>
                </li>
              ))}
            </ul>
          )}
        </section>
      </PageContainer>
    </>
  );
}
