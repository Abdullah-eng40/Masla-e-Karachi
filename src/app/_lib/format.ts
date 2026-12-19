/**
 * ONE place for every number and date shown on the pages, so English and
 * Urdu screens format things the same way.
 *
 * Digits: Latin digits (0-9) are used on BOTH languages by default, because
 * tracking codes, phone numbers and counters are all Latin. To switch Urdu
 * pages to Urdu digits (۰-۹) change USE_URDU_DIGITS to true - nothing else.
 */
export type AppLocale = "en" | "ur";

export const USE_URDU_DIGITS = false;

// Always show Karachi time, so server and browser print the same day.
const TIME_ZONE = "Asia/Karachi";

function intlLocale(locale: AppLocale): string {
  const base = locale === "ur" ? "ur-PK" : "en-GB";
  return `${base}-u-nu-${locale === "ur" && USE_URDU_DIGITS ? "arabext" : "latn"}`;
}

export function toAppLocale(value: string): AppLocale {
  return value === "ur" ? "ur" : "en";
}

export function formatNumber(value: number, locale: AppLocale): string {
  if (!Number.isFinite(value)) return "-";
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

/** e.g. "28 Sept 2026" / "28 ستمبر، 2026". Returns "-" for an invalid date. */
export function formatDate(iso: string | Date, locale: AppLocale): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(date);
}
