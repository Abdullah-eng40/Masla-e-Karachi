import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/motion";
import PartnerLogo from "@/components/layout/PartnerLogo";
import { Icon, type IconName } from "@/components/ui";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).about;
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/about", title: t.title, description: t.body });
}

/** Page 15: About - why the platform exists, how it works, its principles and its honest limits. */
export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const m = getMessages(locale);
  const t = m.about;
  const partner = m.partner;

  const steps: { icon: IconName; title: string; text: string }[] = [
    { icon: "camera", title: t.step1Title, text: t.step1Text },
    { icon: "shield-check", title: t.step2Title, text: t.step2Text },
    { icon: "building", title: t.step3Title, text: t.step3Text },
    { icon: "check-circle", title: t.step4Title, text: t.step4Text },
  ];

  const principles: { icon: IconName; title: string; text: string }[] = [
    { icon: "user-off", title: t.anonymityTitle, text: t.anonymityText },
    { icon: "target", title: t.accountabilityTitle, text: t.accountabilityText },
    { icon: "eye", title: t.transparencyTitle, text: t.transparencyText },
    { icon: "trophy", title: t.recognitionTitle, text: t.recognitionText },
  ];

  return (
    <>
      <PageHero
        eyebrow={t.eyebrow}
        title={t.title}
        subtitle={t.body}
        action={
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <LinkButton href={`/${locale}/feed`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
              {m.feed.title}
            </LinkButton>
            <LinkButton href={`/${locale}/report`} className="min-h-12 w-full px-6 sm:w-auto">
              <Icon name="plus" size={20} />
              {m.feed.reportCta}
            </LinkButton>
          </div>
        }
      />

      <PageContainer className="flex flex-col gap-16 py-12 sm:gap-20 sm:py-16 lg:py-20">
        {/* ------------------------------------------------- Problem + how it works */}
        <section aria-labelledby="why-title" className="grid gap-8 lg:grid-cols-[1fr_1.25fr] lg:gap-14">
          <Reveal>
            <div className="lg:sticky lg:top-24">
              <h2 id="why-title" className="text-[clamp(1.375rem,3vw,2rem)] font-semibold leading-snug text-ink">
                {t.whyTitle}
              </h2>
              <p className="mt-4 text-base leading-relaxed text-ink-2">{t.whyText}</p>
            </div>
          </Reveal>

          <div>
            <Reveal>
              <h2 className="text-[clamp(1.375rem,3vw,2rem)] font-semibold leading-snug text-ink">{t.howTitle}</h2>
              <p className="mb-6 mt-2 text-sm text-ink-2 sm:text-base">{t.howSub}</p>
            </Reveal>
            <ol className="flex flex-col gap-3">
              {steps.map((step, index) => (
                <li key={step.title}>
                  <Reveal delay={index * 80}>
                    <div className="card-surface hover-lift flex items-start gap-4 p-5">
                      <span
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-neon/30 bg-bg text-neon"
                        aria-hidden="true"
                      >
                        <Icon name={step.icon} size={22} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-base font-semibold text-ink sm:text-lg">{step.title}</h3>
                          <span className="font-mono text-sm font-semibold text-ink-3" dir="ltr" aria-hidden="true">
                            0{index + 1}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{step.text}</p>
                      </div>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ------------------------------------------------- Principles */}
        <section aria-labelledby="principles-title">
          <Reveal>
            <h2 id="principles-title" className="text-[clamp(1.375rem,3vw,2rem)] font-semibold leading-snug text-ink">
              {t.principlesTitle}
            </h2>
            <p className="mb-6 mt-2 max-w-2xl text-sm text-ink-2 sm:text-base">{t.principlesSub}</p>
          </Reveal>
          <ul className="grid gap-4 sm:grid-cols-2">
            {principles.map((item, index) => (
              <li key={item.title}>
                <Reveal delay={(index % 2) * 80} className="h-full">
                  <div className="card-surface hover-lift flex h-full flex-col gap-4 p-6">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                      <Icon name={item.icon} size={22} />
                    </span>
                    <h3 className="text-lg font-semibold text-ink">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-ink-2 sm:text-base">{item.text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
          <Reveal>
            <Link href={`/${locale}/rankings`} className="link-underline mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-neon">
              {t.rankingsCta}
              <Icon name="arrow-right" size={16} mirror />
            </Link>
          </Reveal>
        </section>

        {/* ------------------------------------------------- Limits */}
        <section aria-labelledby="limits-title">
          <Reveal>
            <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
              <div className="card-surface flex flex-col gap-3 p-6 sm:p-8">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink-2" aria-hidden="true">
                  <Icon name="info" size={22} />
                </span>
                <h2 id="limits-title" className="text-xl font-semibold text-ink">
                  {t.limitsTitle}
                </h2>
                <p className="text-sm leading-relaxed text-ink-2 sm:text-base">{t.limitsText}</p>
              </div>
              <div className="flex flex-col gap-3 rounded-2xl border border-warn/40 bg-warn/5 p-6 sm:p-8">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-warn/40 bg-warn/10 text-warn" aria-hidden="true">
                  <Icon name="phone" size={22} />
                </span>
                <h2 className="text-xl font-semibold text-ink">{t.emergencyTitle}</h2>
                <p className="text-sm leading-relaxed text-ink-2 sm:text-base">{t.emergencyText}</p>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------- Helpers (name public, reporter anonymous, credit is not politics) */}
        <section aria-labelledby="helpers-title">
          <Reveal>
            <div className="card-surface flex flex-col gap-5 p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                  <Icon name="users" size={22} />
                </span>
                <div>
                  <h2 id="helpers-title" className="text-xl font-semibold text-ink">
                    {t.helpersTitle}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{t.helpersText}</p>
                </div>
              </div>
              <ul className="grid gap-3 sm:grid-cols-3">
                {[t.helpersItem1, t.helpersItem2, t.helpersItem3].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 rounded-xl border border-line bg-bg/60 px-4 py-3 text-sm leading-relaxed text-ink-2">
                    <Icon name="check-circle" size={16} className="mt-1 shrink-0 text-neon" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link href={`/${locale}/helpers`} className="link-underline inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-neon">
                {m.helpers.rankingsLink}
                <Icon name="arrow-right" size={16} mirror />
              </Link>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------- Partner */}
        <section aria-labelledby="partner-title">
          <Reveal>
            <div className="card-surface flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
              <PartnerLogo size="lg" alt={partner.alt} />
              <div>
                <h2 id="partner-title" className="text-xl font-semibold text-ink">
                  {partner.aboutTitle}: {partner.name}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{partner.aboutText}</p>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ------------------------------------------------- CTA */}
        <Reveal>
          <section className="flex flex-col gap-5 card-filled p-6 sm:flex-row sm:items-center sm:justify-between sm:p-10">
            <div className="max-w-xl">
              <h2 className="text-xl font-semibold text-ink sm:text-2xl">{t.ctaTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{t.ctaText}</p>
            </div>
            <LinkButton href={`/${locale}/report`} className="min-h-12 w-full shrink-0 px-7 sm:w-auto">
              <Icon name="plus" size={20} />
              {m.feed.reportCta}
            </LinkButton>
          </section>
        </Reveal>
      </PageContainer>
    </>
  );
}
