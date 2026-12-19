import { formatMessage, getMessages } from "@/messages";

/**
 * Pure helpers that build the share message and the per-platform share URLs.
 * Used by both the Complaint Detail page (ShareButtons.tsx) and the feed card
 * (ComplaintCard.tsx), so the wording and the privacy rule live in ONE place.
 *
 * Privacy rule: a sensitive report gets a generic message. No category, no
 * area, no description - the shared text must never hint at what it is about.
 */

export type ShareLocale = "en" | "ur";

export interface ShareContentInput {
  /** NEXT_PUBLIC_SITE_URL or the current origin. No trailing slash. */
  baseUrl: string;
  /** The language the visitor is reading. The link points at the same one. */
  locale: ShareLocale | string;
  complaintId: string;
  categoryLabelEn: string;
  categoryLabelUr: string;
  areaName?: string;
  isSensitive?: boolean;
}

export interface ShareContent {
  url: string;
  lineEn: string;
  lineUr: string;
  /** Both languages plus the link, for apps that take one text field. */
  text: string;
}

export interface ShareLinks {
  whatsapp: string;
  facebook: string;
  x: string;
  telegram: string;
}

export function buildShareContent(input: ShareContentInput): ShareContent {
  const en = getMessages("en").complaint;
  const ur = getMessages("ur").complaint;
  // Only the two real languages can appear in the link; anything else falls back to English, and a trailing
  // slash on the base address never makes a double slash.
  const locale: ShareLocale = input.locale === "ur" ? "ur" : "en";
  const baseUrl = input.baseUrl.replace(/\/+$/, "");
  const url = `${baseUrl}/${locale}/complaint/${encodeURIComponent(input.complaintId)}`;
  const area = input.areaName ?? "";
  const lineEn = input.isSensitive
    ? en.shareMessageSensitive
    : formatMessage(en.shareMessage, { category: input.categoryLabelEn, area });
  const lineUr = input.isSensitive
    ? ur.shareMessageSensitive
    : formatMessage(ur.shareMessage, { category: input.categoryLabelUr, area });
  return { url, lineEn, lineUr, text: `${lineEn}\n${lineUr}\n\n${url}` };
}

/** WhatsApp, Facebook, X and Telegram links. Instagram has no web share link, so it is not here. */
export function buildShareLinks(content: ShareContent): ShareLinks {
  const lines = `${content.lineEn}\n${content.lineUr}`;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(content.text)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(content.url)}`,
    x: `https://x.com/intent/tweet?text=${encodeURIComponent(lines)}&url=${encodeURIComponent(content.url)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(content.url)}&text=${encodeURIComponent(lines)}`,
  };
}

/** NEXT_PUBLIC_SITE_URL without a trailing slash, or "" when it is not set. */
export function getEnvSiteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ?? "";
}

/** Browser: env value, else the current origin. Server render: env value only (keeps hydration identical). */
export function getBaseUrl(): string {
  return getEnvSiteUrl() || (typeof window !== "undefined" ? window.location.origin : "");
}

/** Old-browser fallback for copying when the Clipboard API is missing or blocked. */
export function legacyCopy(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Clipboard API first, then the old-browser fallback. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  return legacyCopy(text);
}
