import type { Metadata } from "next";
import { getMessages } from "@/messages";
import { toAppLocale } from "../../_lib/format";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import SettingsPanel from "./SettingsPanel";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: getMessages(toAppLocale(locale)).settings.title };
}

/** Page 9: Settings - language, alerts, the app install and what this browser keeps. */
export default async function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const loc = toAppLocale(locale);
  const t = getMessages(loc).settings;
  return (
    <>
      <PageHero compact eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <SettingsPanel locale={loc} />
      </PageContainer>
    </>
  );
}
