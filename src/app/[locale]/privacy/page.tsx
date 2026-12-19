import type { Metadata } from "next";
import { Reveal } from "@/components/motion";
import { Icon, cn, type IconName } from "@/components/ui";
import { getMessages } from "@/messages";
import { buildPageMetadata } from "../../_lib/seo";
import ContentPage, { type ContentSection } from "../../_components/ContentPage";
import LinkButton from "../../_components/LinkButton";

// The page intro in the message files is longer than a search-result snippet (160 characters), so a short one is kept here (en / ur).
const DESCRIPTION = {
  en: "We do not ask for your name, email or phone number. Photos are stripped of location and device data before they are stored.",
  ur: "ہم آپ کا نام، ای میل یا فون نمبر نہیں مانگتے۔ تصاویر محفوظ کرنے سے پہلے ان سے لوکیشن اور ڈیوائس کا ڈیٹا ہٹا دیا جاتا ہے۔",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = getMessages(locale).privacy;
  const lang = locale === "ur" ? "ur" : "en";
  return buildPageMetadata({ locale: lang, path: "/privacy", title: t.title, description: DESCRIPTION[lang] });
}

/** One of the three short promise cards shown above the full text. */
function PromiseCard({
  icon,
  itemIcon,
  title,
  items,
  featured = false,
}: {
  icon: IconName;
  itemIcon: IconName;
  title: string;
  items: string[];
  featured?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-full flex-col gap-4 rounded-2xl border p-5 sm:p-6",
        featured ? "border-neon/40 bg-neon/5" : "border-line bg-surface-1"
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
            featured ? "border-neon/40 bg-surface-3 text-ink" : "border-line bg-surface-2 text-ink"
          )}
          aria-hidden="true"
        >
          <Icon name={icon} size={20} />
        </span>
        <h3 className="text-base font-semibold leading-snug text-ink sm:text-lg">{title}</h3>
      </div>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink-2">
            <Icon name={itemIcon} size={16} className="mt-1.5 text-neon" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A plain bullet list used inside the text sections. */
function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-sm leading-relaxed sm:text-base">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-neon" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Page 16: Privacy Charter - what is (and is not) collected. Mirrors what the API routes really do. */
export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const m = getMessages(locale);
  const t = m.privacy;

  const deviceItems = [t.deviceItem1, t.deviceItem2, t.deviceItem3, t.deviceItem4];
  const storedItems = [t.storedItem1, t.storedItem2, t.storedItem3, t.storedItem4];
  const cookieItems = [t.cookiesItem1, t.cookiesItem2, t.cookiesItem3, t.cookiesItem4, t.cookiesItem5];
  const retentionItems = [t.retentionItem1, t.retentionItem2, t.retentionItem3, t.retentionItem4];

  const sections: ContentSection[] = [
    { id: "not-collected", icon: "user-off", heading: t.neverHeading, body: <p>{t.neverBody}</p> },
    {
      id: "stored",
      icon: "info",
      heading: t.storedHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.storedIntro}</p>
          <BulletList items={storedItems} />
        </div>
      ),
    },
    { id: "tracking-code", icon: "lock", heading: t.codeHeading, body: <p>{t.codeBody}</p> },
    { id: "ip-address", icon: "globe", heading: t.ipHeading, body: <p>{t.ipBody}</p> },
    { id: "photos", icon: "camera", heading: t.photosHeading, body: <p>{t.photosBody}</p> },
    { id: "sensitive", icon: "shield-alert", heading: t.sensitiveHeading, body: <p>{t.sensitiveBody}</p> },
    { id: "helpers", icon: "users", heading: t.helpersHeading, body: <p>{t.helpersBody}</p> },
    { id: "who-sees", icon: "eye", heading: t.whoSeesHeading, body: <p>{t.whoSeesBody}</p> },
    {
      id: "cookies",
      icon: "settings",
      heading: t.cookiesHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.cookiesIntro}</p>
          <BulletList items={cookieItems} />
          <p>{t.cookiesNote}</p>
        </div>
      ),
    },
    {
      id: "device",
      icon: "phone",
      tone: "notice",
      heading: t.deviceHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.deviceIntro}</p>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {deviceItems.map((item) => (
              <li key={item} className="flex items-start gap-3 rounded-xl border border-line bg-bg/60 px-4 py-3 text-sm leading-relaxed">
                <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="text-ink">{t.deviceWarn}</p>
          <div className="rounded-xl border border-line bg-surface-2/60 p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-ink sm:text-base">{t.deviceAdviceTitle}</h3>
            <p className="mt-1.5 text-sm leading-relaxed sm:text-base">{t.deviceAdvice}</p>
          </div>
          <LinkButton href={`/${locale}/settings`} variant="outline" className="w-full self-start sm:w-auto">
            <Icon name="settings" size={18} />
            {t.settingsCta}
          </LinkButton>
        </div>
      ),
    },
    {
      id: "retention",
      icon: "clock",
      heading: t.retentionHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.retentionIntro}</p>
          <BulletList items={retentionItems} />
        </div>
      ),
    },
    { id: "services", icon: "globe", heading: t.servicesHeading, body: <p>{t.servicesBody}</p> },
    {
      id: "removal",
      icon: "mail",
      heading: t.removalHeading,
      body: (
        <div className="flex flex-col gap-4">
          <p>{t.removalBody}</p>
          <LinkButton href={`/${locale}/contact?type=takedown`} variant="outline" className="w-full self-start sm:w-auto">
            <Icon name="mail" size={18} />
            {t.removalCta}
          </LinkButton>
        </div>
      ),
    },
  ];

  const highlights = (
    <section aria-labelledby="privacy-glance">
      <Reveal>
        <h2 id="privacy-glance" className="tracking-overline mb-4 text-xs font-semibold text-ink-3">
          {t.glanceTitle}
        </h2>
      </Reveal>
      <div className="grid gap-4 md:grid-cols-3">
        <Reveal className="h-full">
          <PromiseCard
            featured
            icon="user-off"
            itemIcon="close"
            title={t.neverTitle}
            items={[t.neverItem1, t.neverItem2, t.neverItem3]}
          />
        </Reveal>
        <Reveal delay={80} className="h-full">
          <PromiseCard icon="shield-check" itemIcon="lock" title={t.hiddenTitle} items={[t.hiddenItem1, t.hiddenItem2, t.hiddenItem3]} />
        </Reveal>
        <Reveal delay={160} className="h-full">
          <PromiseCard
            featured
            icon="eye"
            itemIcon="check-circle"
            title={t.publicTitle}
            items={[t.publicItem1, t.publicItem2, t.publicItem3]}
          />
        </Reveal>
      </div>
    </section>
  );

  return (
    <ContentPage
      eyebrow={t.eyebrow}
      title={t.title}
      intro={t.body}
      tocTitle={t.tocTitle}
      numbered
      highlights={highlights}
      sections={sections}
      action={
        <LinkButton href={`/${locale}/settings`} variant="outline" className="min-h-12 w-full px-6 sm:w-auto">
          <Icon name="settings" size={18} />
          {t.settingsCta}
        </LinkButton>
      }
    >
      <Reveal>
        <section className="flex flex-col gap-5 card-filled p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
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
