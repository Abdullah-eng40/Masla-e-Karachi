import type { Metadata } from "next";
import { Reveal } from "@/components/motion";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import ContentPage, { type ContentSection } from "../../_components/ContentPage";
import EmergencyNumbers from "../../_components/EmergencyNumbers";
import LinkButton from "../../_components/LinkButton";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).terms;
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/terms", title: t.title, description: t.body });
}

/** Page 17: Terms of Use. Same document layout as the Privacy Charter (numbered sections + table of contents). */
export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = getMessages(locale).terms;

  const notAllowed = [t.allowedNot1, t.allowedNot2, t.allowedNot3, t.allowedNot4, t.allowedNot5];

  const sections: ContentSection[] = [
    {
      id: "allowed",
      icon: "check-circle",
      heading: t.allowedHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.allowedIntro}</p>
          <p className="font-medium text-ink">{t.allowedNotTitle}</p>
          <ul className="flex flex-col gap-2.5">
            {notAllowed.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm leading-relaxed sm:text-base">
                <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ),
    },
    { id: "real-problems", icon: "target", heading: t.realHeading, body: <p>{t.realBody}</p> },
    { id: "responsibility", icon: "user-off", heading: t.responsibilityHeading, body: <p>{t.responsibilityBody}</p> },
    { id: "moderation", icon: "shield-check", heading: t.moderationHeading, body: <p>{t.moderationBody}</p> },
    {
      id: "takedown",
      icon: "mail",
      heading: t.takedownHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.takedownBody}</p>
          <LinkButton href={`/${locale}/contact?type=takedown`} variant="outline" className="w-full self-start sm:w-auto">
            <Icon name="mail" size={18} />
            {t.takedownCta}
          </LinkButton>
        </div>
      ),
    },
    {
      id: "emergency",
      icon: "phone",
      tone: "notice",
      heading: t.emergencyHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.emergencyBody}</p>
          <EmergencyNumbers locale={locale} />
        </div>
      ),
    },
    { id: "helpers", icon: "users", heading: t.helpersHeading, body: <p>{t.helpersBody}</p> },
    { id: "no-guarantee", icon: "info", heading: t.guaranteeHeading, body: <p>{t.guaranteeBody}</p> },
    { id: "limits", icon: "clock", heading: t.limitsHeading, body: <p>{t.limitsBody}</p> },
  ];

  return (
    <ContentPage
      eyebrow={t.eyebrow}
      title={t.title}
      intro={t.body}
      tocTitle={t.tocTitle}
      numbered
      sections={sections}
      action={
        <LinkButton href={`/${locale}/privacy`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
          <Icon name="lock" size={18} />
          {t.privacyCta}
        </LinkButton>
      }
    >
      <Reveal>
        <section className="flex flex-col gap-5 card-filled p-6 print:hidden sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold text-ink sm:text-xl">{t.helpTitle}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{t.helpText}</p>
          </div>
          <LinkButton href={`/${locale}/contact`} className="min-h-12 w-full shrink-0 px-7 sm:w-auto">
            <Icon name="mail" size={18} />
            {t.helpCta}
          </LinkButton>
        </section>
      </Reveal>
    </ContentPage>
  );
}
