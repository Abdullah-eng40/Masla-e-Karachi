import Link from "next/link";
import { Icon, cn } from "@/components/ui";
import type { Locale } from "@/components/layout/locale";
import { getMessages } from "@/messages";
import type { HelperSummary } from "@/components/complaint/types";

export interface HelperBadgeProps {
  helper: HelperSummary;
  locale: Locale;
  className?: string;
}

/**
 * Name + small type label of a verified helper, linking to /[locale]/helpers/[slug].
 *
 * ONE design for every helper type (individual, NGO, party): same colours, same shape, no logo, no
 * slogan. Only the text label differs. This keeps the site neutral (it is not a political platform).
 * A helper with fewer than 3 settled fixes also gets a small "New" mark (decision F8).
 *
 * No "use client": it works in server pages (helpers ranking, profile) and in client components.
 */
export default function HelperBadge({ helper, locale, className }: HelperBadgeProps) {
  const m = getMessages(locale);
  const name = locale === "ur" ? helper.nameUr : helper.nameEn;
  const typeLabel = (m.helperType as Record<string, string>)[helper.helperType] ?? helper.helperType;

  return (
    <Link
      href={`/${locale}/helpers/${encodeURIComponent(helper.slug)}`}
      className={cn(
        "inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-surface-2 px-3 py-1 align-middle text-sm",
        "transition-colors hover:border-neon/50 hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon",
        className
      )}
    >
      <Icon name="shield-check" size={16} className="shrink-0 text-ink-3" />
      <span className="min-w-0 truncate font-semibold text-ink">{name}</span>
      <span className="shrink-0 rounded-md border border-line bg-surface-3 px-1.5 py-0.5 text-xs font-medium leading-none text-ink-2">
        {typeLabel}
      </span>
      {helper.isNew && (
        <span className="shrink-0 rounded-md border border-neon/40 px-1.5 py-0.5 text-xs font-medium leading-none text-neon">
          {m.helpers.newBadge}
        </span>
      )}
    </Link>
  );
}
