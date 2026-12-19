import type { Metadata } from "next";
import { Reveal } from "@/components/motion";
import { Icon, SafeImage, type IconName } from "@/components/ui";
import GetAppPanel from "@/components/layout/GetAppPanel";
import IosInstallGuide from "@/components/layout/IosInstallGuide";
import PartnerLogo from "@/components/layout/PartnerLogo";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import LinkButton from "../../_components/LinkButton";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).app;
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/app", title: t.title, description: t.subtitle });
}

/** Phone drawn with CSS: shown until the owner adds public/images/app/phone.webp (then the picture replaces it). */
function PhoneFallback() {
  return (
    <div className="mx-auto flex aspect-[9/18] w-56 flex-col gap-3 rounded-[28px] border-2 border-[var(--card-border-hover)] bg-bg-deep p-3" aria-hidden="true">
      <div className="mx-auto h-1.5 w-16 rounded-full bg-surface-3" />
      <div className="bg-grid flex flex-1 flex-col justify-end gap-2 rounded-[var(--radius-card)] bg-surface-1 p-3">
        <div className="h-3 w-3/4 rounded-[3px] bg-surface-3" />
        <div className="h-3 w-1/2 rounded-[3px] bg-surface-3" />
        <div className="mt-2 flex h-10 items-center justify-center rounded-[var(--radius-button)] bg-lime text-on-lime">
          <Icon name="plus" size={20} />
        </div>
      </div>
    </div>
  );
}

/**
 * /app: the real "Get App" page. The site is a web app (PWA), so installing is one tap on Android and three steps on iPhone.
 * There is no Play Store or App Store badge, on purpose: a badge is added only when a real store link exists.
 * No sign-up or form (anonymity). The install button itself is the client component GetAppPanel.
 */
export default async function AppPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const m = getMessages(locale);
  const t = m.app;
  const partner = m.partner;

  const benefits: { icon: IconName; title: string; text: string }[] = [
    { icon: "download", title: t.benefit1Title, text: t.benefit1Text },
    { icon: "bolt", title: t.benefit2Title, text: t.benefit2Text },
    { icon: "user-off", title: t.benefit3Title, text: t.benefit3Text },
  ];
  const faqs = [
    { q: t.faq1Q, a: t.faq1A },
    { q: t.faq2Q, a: t.faq2A },
    { q: t.faq3Q, a: t.faq3A },
    { q: t.faq4Q, a: t.faq4A },
  ];

  return (
    <>
      <PageHero eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} action={<GetAppPanel />} />

      <PageContainer className="flex flex-col gap-16 py-12 sm:py-16">
        <Reveal>
          <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_16rem]">
            <div>
              <h2 className="heading-2 mb-6 text-ink">{t.benefitsTitle}</h2>
              <ul className="grid gap-4 sm:grid-cols-3">
                {benefits.map((b, index) => (
                  <li key={b.title} className="card-surface flex flex-col gap-3 p-5">
                    <span className="flex items-center justify-between">
                      <span className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink" aria-hidden="true">
                        <Icon name={b.icon} size={22} />
                      </span>
                      <span className="numeral text-4xl text-ink-3" aria-hidden="true">{`0${index + 1}`}</span>
                    </span>
                    <h3 className="heading-3 !text-lg text-ink">{b.title}</h3>
                    <p className="text-sm leading-relaxed text-ink-2">{b.text}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div className="hidden md:block">
              <SafeImage
                src="/images/app/phone.webp"
                alt=""
                width={320}
                height={640}
                className="mx-auto h-auto w-56"
                fallback={<PhoneFallback />}
              />
            </div>
          </div>
        </Reveal>

        <section id="ios-guide" className="scroll-mt-24" aria-labelledby="ios-guide-title">
          <Reveal>
            <h2 id="ios-guide-title" className="heading-2 text-ink">{t.iosTitle}</h2>
            <p className="mb-6 mt-2 max-w-2xl text-sm leading-relaxed text-ink-2 sm:text-base">{t.iosIntro}</p>
            <IosInstallGuide locale={locale} />
          </Reveal>
        </section>

        <section aria-labelledby="faq-title">
          <Reveal>
            <h2 id="faq-title" className="heading-2 mb-6 text-ink">{t.faqTitle}</h2>
            <div className="flex flex-col gap-3">
              {faqs.map((f) => (
                <details key={f.q} className="card-surface group p-5">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <Icon name="plus" size={20} className="shrink-0 transition-transform duration-200 group-open:rotate-45" />
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-ink-2">{f.a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </section>

        <Reveal>
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <span className="text-xs text-ink-3 sm:text-sm">{partner.label}</span>
              <PartnerLogo size="md" alt={partner.alt} />
            </div>
            <LinkButton href={`/${locale}`} variant="outline" className="min-h-12 px-6">
              {m.footer.home}
            </LinkButton>
          </div>
        </Reveal>
      </PageContainer>
    </>
  );
}
