import en from "./en.json";
import ur from "./ur.json";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/components/layout/locale";

/** Shape of every language file. ur.json must have exactly the same keys as en.json. */
export type Messages = typeof en;

const dictionaries: Record<Locale, Messages> = { en, ur };

/** Returns the text dictionary for a locale; unknown locales fall back to English. */
export function getMessages(locale: string): Messages {
  return (LOCALES as readonly string[]).includes(locale) ? dictionaries[locale as Locale] : dictionaries[DEFAULT_LOCALE];
}

/** Replaces {placeholders}, e.g. formatMessage("{count} days ago", { count: 3 }). */
export function formatMessage(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
