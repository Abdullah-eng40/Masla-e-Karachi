import type { Metadata } from "next";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import TrackForm from "./TrackForm";

interface TrackPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ code?: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).track;
  // Canonical is always the clean /{locale}/track. The ?code= value is private to the reporter and is never read here,
  // so it cannot reach any meta tag. The page stays indexable, but its links are not followed.
  return {
    ...buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/track", title: t.title, description: t.subtitle }),
    robots: { index: true, follow: false },
  };
}

/** Page 6: Track Complaint - no login, only the tracking code the reporter saved. */
export default async function TrackPage({ params, searchParams }: TrackPageProps) {
  const { locale } = await params;
  const { code } = await searchParams;
  const isUrdu = locale === "ur";
  const t = getMessages(locale).track;

  return (
    <>
      <PageHero compact eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <TrackForm locale={isUrdu ? "ur" : "en"} initialCode={typeof code === "string" ? code.slice(0, 40) : ""} />
      </PageContainer>
    </>
  );
}
