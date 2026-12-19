import type { Metadata } from "next";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { getMapPointsResult } from "../../_lib/data";
import { buildPageMetadata } from "../../_lib/seo";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ServiceUnavailable from "../../_components/ServiceUnavailable";
import ComplaintsMap from "./ComplaintsMap";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const m = getMessages(locale).map;
  // Canonical is always the clean URL: ?page=, ?sort= and filter variants all point to /{locale}/map.
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/map", title: m.title, description: m.subtitle });
}

/** Page 5: Live Map - every public complaint as a status pin, with filters and a list. Sensitive reports are never shown. */
export default async function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const isUrdu = locale === "ur";
  const m = getMessages(locale);
  const { data: points, unavailable } = await getMapPointsResult();

  return (
    <>
      <PageHero
        compact
        eyebrow={m.map.eyebrow}
        title={m.map.title}
        subtitle={m.map.subtitle}
        action={
          <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-7 sm:w-auto">
            <Icon name="plus" size={20} />
            {m.feed.reportCta}
          </LinkButton>
        }
      />

      <PageContainer className="py-6 sm:py-8">
        {unavailable ? (
          <ServiceUnavailable isUrdu={isUrdu} />
        ) : (
          <ComplaintsMap points={points} locale={isUrdu ? "ur" : "en"} />
        )}
      </PageContainer>
    </>
  );
}
