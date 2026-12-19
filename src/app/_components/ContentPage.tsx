import type { ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { Icon, cn, type IconName } from "@/components/ui";
import DocumentToc from "./DocumentToc";
import PageContainer from "./PageContainer";
import PageHero from "./PageHero";

export interface ContentSection {
  heading: string;
  body: ReactNode;
  /** Anchor id used by the table of contents. Defaults to section-1, section-2, ... */
  id?: string;
  /** Small icon tile before the heading. */
  icon?: IconName;
  /** "notice" draws the section with an amber outline, for things the reader should act on. */
  tone?: "default" | "notice";
}

/**
 * Layout for text pages (Privacy / Terms / Contact): a hero band, an optional highlight area,
 * then titled sections. Pass `tocTitle` to get the sticky table of contents with anchor links;
 * pass `numbered` to number the sections.
 */
export default function ContentPage({
  title,
  intro,
  sections,
  children,
  eyebrow,
  action,
  highlights,
  tocTitle,
  numbered = false,
}: {
  title: string;
  intro?: string;
  sections: ContentSection[];
  children?: ReactNode;
  eyebrow?: string;
  action?: ReactNode;
  /** Shown between the hero and the sections (for example key promises). */
  highlights?: ReactNode;
  tocTitle?: string;
  numbered?: boolean;
}) {
  const withIds = sections.map((section, index) => ({ ...section, id: section.id ?? `section-${index + 1}` }));
  const hasToc = Boolean(tocTitle) && withIds.length > 1;

  const list = (
    <div className={cn("flex min-w-0 flex-col gap-4 sm:gap-5", !hasToc && "mx-auto w-full max-w-3xl")}>
      {withIds.map((section, index) => {
        const notice = section.tone === "notice";
        return (
          <Reveal key={section.id}>
            <section
              id={section.id}
              aria-labelledby={`${section.id}-title`}
              className={cn(
                "scroll-mt-24 p-5 sm:p-7",
                notice ? "rounded-2xl border border-warn/40 bg-warn/5" : "card-surface"
              )}
            >
              <div className="mb-4 flex items-center gap-3.5">
                {section.icon && (
                  <span
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border",
                      notice ? "border-warn/40 bg-warn/10 text-warn" : "border-neon/30 bg-surface-3 text-ink"
                    )}
                    aria-hidden="true"
                  >
                    <Icon name={section.icon} size={20} />
                  </span>
                )}
                <h2 id={`${section.id}-title`} className="min-w-0 flex-1 text-lg font-semibold leading-snug text-ink sm:text-xl">
                  {section.heading}
                </h2>
                {numbered && (
                  <span className="font-mono text-sm font-semibold text-ink-3" dir="ltr" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                )}
              </div>
              <div className="text-sm leading-relaxed text-ink-2 sm:text-base">{section.body}</div>
            </section>
          </Reveal>
        );
      })}
      {children}
    </div>
  );

  return (
    <>
      <PageHero eyebrow={eyebrow} title={title} subtitle={intro} action={action} compact />
      <PageContainer className="flex max-w-6xl flex-col gap-10 py-10 sm:gap-12 sm:py-14">
        {highlights}
        {hasToc ? (
          <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-14">
            <DocumentToc title={tocTitle ?? ""} items={withIds.map((section) => ({ id: section.id, label: section.heading }))} />
            {list}
          </div>
        ) : (
          list
        )}
      </PageContainer>
    </>
  );
}
