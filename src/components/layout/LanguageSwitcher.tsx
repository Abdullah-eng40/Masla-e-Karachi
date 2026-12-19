"use client";

import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/components/ui";
import { LOCALES, getLocaleFromPathname, withLocale, type Locale } from "./locale";

export interface LanguageSwitcherProps {
  className?: string;
}

const SHORT_LABELS: Record<Locale, string> = { en: "EN", ur: "اردو" };

/**
 * Two-option switch between English and Urdu. Reads the active locale from the URL and navigates to the same page with
 * the locale segment swapped. The active option is filled with the text colour (white on dark, black on light), not lime:
 * lime is kept for the one main action of a screen. The group is always left-to-right so "EN | اردو" never swaps places.
 */
export default function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const pathname = usePathname();
  const router = useRouter();
  const active = getLocaleFromPathname(pathname);

  return (
    <div
      role="group"
      aria-label="Language / زبان"
      dir="ltr"
      className={cn("inline-flex items-center gap-0.5 rounded-[var(--radius-button)] border border-line p-0.5 text-sm", className)}
    >
      {LOCALES.map((locale) => {
        const isActive = locale === active;
        return (
          <button
            key={locale}
            type="button"
            aria-pressed={isActive}
            lang={locale}
            onClick={() => router.push(withLocale(pathname, locale))}
            className={cn(
              "min-h-10 min-w-11 rounded-[calc(var(--radius-button)-2px)] px-3 font-semibold transition-[background-color,color] duration-200",
              "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon",
              isActive ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-3 hover:text-ink"
            )}
          >
            {SHORT_LABELS[locale]}
          </button>
        );
      })}
    </div>
  );
}
