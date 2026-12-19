import type { Metadata } from "next";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { toAppLocale } from "../../_lib/format";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import NotificationsList from "./NotificationsList";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: getMessages(toAppLocale(locale)).notifications.title };
}

/** Page 8: Notifications - status changes of the complaints saved in this browser. */
export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const loc = toAppLocale(locale);
  const t = getMessages(loc).notifications;
  return (
    <>
      <PageHero
        compact
        eyebrow={t.eyebrow}
        title={t.title}
        subtitle={t.subtitle}
        action={
          <LinkButton href={`/${loc}/settings`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
            <Icon name="settings" size={18} />
            {t.settings}
          </LinkButton>
        }
      />
      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <NotificationsList locale={loc} />
      </PageContainer>
    </>
  );
}
