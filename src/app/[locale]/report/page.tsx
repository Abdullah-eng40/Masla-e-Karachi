import type { Metadata } from "next";
import type { ReactNode } from "react";
import ReportForm from "@/components/report/ReportForm";
import { Icon, type IconName } from "@/components/ui";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import LinkButton from "../../_components/LinkButton";

interface ReportPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).report;

  return buildPageMetadata({ locale: locale === "ur" ? "ur" : "en", path: "/report", title: t.metaTitle, description: t.metaDescription });
}

function TrustChip({ icon, label }: { icon: IconName; label: string }) {
  return (
    <li className="inline-flex items-center gap-2 rounded-[var(--radius-chip)] border border-[var(--card-border)] px-3 py-1.5 text-xs font-medium text-ink-2 sm:text-sm">
      <Icon name={icon} size={16} className="text-ink" />
      {label}
    </li>
  );
}

function AsideCard({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "warn" }) {
  return (
    <div className={tone === "warn" ? "rounded-[var(--radius-card)] border border-warn/30 bg-warn/5 p-5" : "card-surface p-5"}>
      {children}
    </div>
  );
}

/**
 * Page 2: Report a Problem. The hero explains the promise (anonymous, four steps),
 * ReportForm holds all the step logic, and the side panel gives short tips, the
 * privacy promise and the emergency number. No login, name, phone or email is
 * collected anywhere on this page.
 */
export default async function ReportPage({ params }: ReportPageProps) {
  const { locale } = await params;
  const t = getMessages(locale).report;
  const base = `/${locale}`;

  const tips: { icon: IconName; title: string; text: string }[] = [
    { icon: "camera", title: t.tip1Title, text: t.tip1Text },
    { icon: "map-pin", title: t.tip2Title, text: t.tip2Text },
    { icon: "file-text", title: t.tip3Title, text: t.tip3Text },
  ];

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className="relative overflow-hidden border-b border-[var(--hairline)]">
        <div className="bg-grid absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto flex w-full max-w-7xl flex-col items-start gap-5 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <p className="eyebrow flex items-center gap-3 motion-safe:animate-fade-up">
            <span className="h-px w-8 bg-ink-3" aria-hidden="true" />
            {t.eyebrow}
          </p>
          <h1 className="text-[length:var(--text-h1)] motion-safe:animate-fade-up" style={{ animationDelay: "80ms" }}>
            {t.pageTitle}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-ink-2 motion-safe:animate-fade-up sm:text-lg" style={{ animationDelay: "160ms" }}>
            {t.pageSubtitle}
          </p>
          <ul className="flex flex-wrap items-center gap-2.5 motion-safe:animate-fade-up" style={{ animationDelay: "240ms" }}>
            <TrustChip icon="user-off" label={t.trustAnon} />
            <TrustChip icon="camera" label={t.trustPhoto} />
            <TrustChip icon="lock" label={t.trustCode} />
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------- Form + aside */}
      <div className="mx-auto grid w-full max-w-7xl items-start gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-10 lg:px-8">
        <div className="min-w-0">
          <ReportForm />
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24" aria-label={t.asideTitle}>
          <AsideCard>
            <h2 className="text-base font-semibold text-ink">{t.asideTitle}</h2>
            <ul className="mt-4 flex flex-col gap-4">
              {tips.map((tip) => (
                <li key={tip.title} className="flex items-start gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink"
                    aria-hidden="true"
                  >
                    <Icon name={tip.icon} size={20} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{tip.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-3">{tip.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </AsideCard>

          <AsideCard>
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-surface-3 text-ink"
                aria-hidden="true"
              >
                <Icon name="shield-check" size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink">{t.asidePrivacyTitle}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-3">{t.asidePrivacyText}</p>
              </div>
            </div>
          </AsideCard>

          <AsideCard tone="warn">
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-chip)] border border-warn/40 bg-warn/10 text-warn"
                aria-hidden="true"
              >
                <Icon name="phone" size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-warn">{t.emergencyTitle}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.emergencyText}</p>
              </div>
            </div>
          </AsideCard>

          <div className="flex flex-col items-start gap-3 px-1">
            <p className="text-sm text-ink-3">{t.alreadyReported}</p>
            <LinkButton href={`${base}/track`} variant="outline" className="w-full sm:w-auto">
              <Icon name="search" size={18} />
              {t.trackLink}
            </LinkButton>
          </div>
        </aside>
      </div>
    </>
  );
}
