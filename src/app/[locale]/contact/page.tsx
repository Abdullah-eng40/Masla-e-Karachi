import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/motion";
import { Icon } from "@/components/ui";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import EmergencyNumbers from "../../_components/EmergencyNumbers";
import PageContainer from "../../_components/PageContainer";
import PageHero from "../../_components/PageHero";
import ContactForm, { type ContactKind } from "./ContactForm";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).contact;
  // Canonical is always the clean URL: ?type= and ?complaint= variants all point to /{locale}/contact.
  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/contact", title: t.title, description: t.body });
}

const CONTACT_EMAIL = "hello@maslaekarachi.com";

// ?type=false / ?type=takedown comes from the "report a mistake" link on a complaint page.
function kindFromQuery(type: string | undefined): ContactKind {
  if (type === "false") return "false_complaint";
  if (type === "takedown") return "takedown";
  return "general";
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Page 18: Contact form (posts to /api/contact) + FAQ. */
export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const initialKind = kindFromQuery(firstValue(query.type));
  const initialComplaint = (firstValue(query.complaint) ?? "").slice(0, 200);
  const m = getMessages(locale);
  const t = m.contact;

  const faqs = [
    [t.faq1Q, t.faq1A],
    [t.faq2Q, t.faq2A],
    [t.faq3Q, t.faq3A],
    [t.faq4Q, t.faq4A],
    [t.faq5Q, t.faq5A],
    [t.faq6Q, t.faq6A],
    [t.faq7Q, t.faq7A],
  ];

  return (
    <>
      <PageHero eyebrow={t.eyebrow} title={t.title} subtitle={t.body} compact />

      <PageContainer className="flex max-w-6xl flex-col gap-12 py-10 sm:gap-16 sm:py-14">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-start lg:gap-10">
          {/* Form first in the page order so phones reach it straight away; on desktop it sits at the far side. */}
          <Reveal className="lg:order-2">
            <section aria-labelledby="contact-form-title" className="card-surface p-5 sm:p-8">
              <h2 id="contact-form-title" className="text-xl font-semibold text-ink sm:text-2xl">
                {t.formTitle}
              </h2>
              <p className="mb-6 mt-2 text-sm leading-relaxed text-ink-2 sm:text-base">{t.formSub}</p>
              {/* key: a link to /contact?type=takedown on this same page must reset the form to that type. */}
              <ContactForm
                key={`${initialKind}:${initialComplaint}`}
                locale={locale === "ur" ? "ur" : "en"}
                initialKind={initialKind}
                initialComplaint={initialKind === "general" ? "" : initialComplaint}
              />
            </section>
          </Reveal>

          <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:order-1">
            <Reveal>
              <div className="card-surface flex flex-col gap-3 p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 text-ink" aria-hidden="true">
                    <Icon name="mail" size={20} />
                  </span>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{t.emailTitle}</h2>
                </div>
                <p className="text-sm leading-relaxed text-ink-2">{t.emailText}</p>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  dir="ltr"
                  className="link-underline w-fit break-all text-start font-mono text-sm font-semibold text-neon sm:text-base"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className="card-surface flex flex-col gap-3 p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink" aria-hidden="true">
                    <Icon name="clock" size={20} />
                  </span>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{t.replyTitle}</h2>
                </div>
                <p className="text-sm leading-relaxed text-ink-2">{t.replyText}</p>
                <p className="flex items-start gap-2 border-t border-line/60 pt-3 text-sm leading-relaxed text-ink-3">
                  <Icon name="lock" size={16} className="mt-1.5" />
                  <span>
                    {t.privacyNote}{" "}
                    <Link href={`/${locale}/privacy`} className="link-underline font-medium text-neon">
                      {m.privacy.title}
                    </Link>
                  </span>
                </p>
              </div>
            </Reveal>

            <Reveal delay={160}>
              <div className="flex flex-col gap-3 rounded-2xl border border-warn/40 bg-warn/5 p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-warn/40 bg-warn/10 text-warn" aria-hidden="true">
                    <Icon name="phone" size={20} />
                  </span>
                  <h2 className="text-base font-semibold text-ink sm:text-lg">{t.emergencyTitle}</h2>
                </div>
                <p className="text-sm leading-relaxed text-ink-2">{t.emergencyText}</p>
                <EmergencyNumbers locale={locale} />
              </div>
            </Reveal>
          </aside>
        </div>

        {/* ------------------------------------------------- FAQ */}
        <section aria-labelledby="faq-title" className="mx-auto w-full max-w-3xl">
          <Reveal>
            <h2 id="faq-title" className="text-[clamp(1.375rem,3vw,2rem)] font-semibold leading-snug text-ink">
              {t.faqTitle}
            </h2>
            <p className="mb-6 mt-2 text-sm text-ink-2 sm:text-base">{t.faqSub}</p>
          </Reveal>
          <Reveal>
            <div className="card-surface divide-y divide-line/60 overflow-hidden">
              {faqs.map(([question, answer]) => (
                <details key={question} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-base font-medium text-ink transition-colors duration-200 hover:bg-surface-2/60 sm:px-6 [&::-webkit-details-marker]:hidden">
                    <span>{question}</span>
                    <Icon name="plus" size={20} className="text-neon transition-transform duration-200 group-open:rotate-45" />
                  </summary>
                  <p className="px-5 pb-5 text-sm leading-relaxed text-ink-2 sm:px-6 sm:text-base">{answer}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </section>
      </PageContainer>
    </>
  );
}
