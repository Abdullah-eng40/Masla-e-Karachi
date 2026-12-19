import type { Metadata } from "next";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/components/layout/locale";
import { SCHEMA_CONTEXT } from "@/components/seo/JsonLd";
import { getSiteUrl } from "./site";

/**
 * SEO helpers: every page declares its canonical URL, hreflang alternates, Open Graph and Twitter data
 * with one call, so the tags are the same everywhere.
 *
 *   export async function generateMetadata({ params }) {
 *     const { locale } = await params;
 *     return buildPageMetadata({ locale: toLocale(locale), path: "/feed", title: "...", description: "..." });
 *   }
 *
 * URLs are RELATIVE (/en/feed): the locale layout sets metadataBase from NEXT_PUBLIC_SITE_URL, and Next.js
 * turns them into absolute URLs. No domain is written here. When NEXT_PUBLIC_SITE_URL is missing there is no
 * metadataBase, so canonical, hreflang and og:url are left OUT (a wrong "localhost" address is worse than none)
 * and nothing throws.
 */

export const SITE_NAME = "Masla-e-Karachi";

/** Open Graph language codes. */
export const OG_LOCALE: Record<Locale, string> = { en: "en_US", ur: "ur_PK" };

export interface PageAlternates {
  canonical: string;
  languages: { en: string; ur: string; "x-default": string };
}

/** "/en/feed" for ("en", "/feed"). The home page is "/en". Tolerates a missing leading slash and trailing slashes. */
export function localePath(locale: Locale, path: string = ""): string {
  const clean = path.trim().replace(/[?#].*$/, "").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
  return clean ? `/${locale}/${clean}` : `/${locale}`;
}

/**
 * canonical = this page in this language; languages = the same page in every language, and x-default = English.
 * Returns undefined when NEXT_PUBLIC_SITE_URL is not set (no metadataBase to resolve the relative URLs).
 */
export function buildAlternates(locale: Locale, path: string = ""): PageAlternates | undefined {
  if (!getSiteUrl()) return undefined;
  const [en, ur] = LOCALES.map((l) => localePath(l, path));
  return {
    canonical: localePath(locale, path),
    languages: { en, ur, "x-default": localePath(DEFAULT_LOCALE, path) },
  };
}

export interface PageMetadataInput {
  locale: Locale;
  /** Path WITHOUT the language, e.g. "/feed". Empty for the home page. */
  path?: string;
  title: string;
  description: string;
  /** true: the title is used as it is (no " | Masla-e-Karachi" suffix from the layout's title template). */
  titleAbsolute?: boolean;
  /** true: robots noindex (private pages such as tracking, settings, admin). */
  noindex?: boolean;
  /** Share picture. Leave out to use the opengraph-image of the route (src/app/[locale]/opengraph-image.tsx). */
  image?: string;
}

/** A full Next.js Metadata object: title, description, alternates, openGraph, twitter and robots. */
export function buildPageMetadata({
  locale,
  path = "",
  title,
  description,
  titleAbsolute = false,
  noindex = false,
  image,
}: PageMetadataInput): Metadata {
  const alternates = buildAlternates(locale, path);
  const otherLocale = LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]);

  return {
    title: titleAbsolute ? { absolute: title } : title,
    description,
    ...(alternates ? { alternates } : {}),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: OG_LOCALE[locale],
      alternateLocale: otherLocale,
      ...(alternates ? { url: alternates.canonical } : {}),
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}


/* ------------------------------------------------------------------------------------------------------------
 * Structured data (JSON-LD). Render the result with <JsonLd data={...} /> (src/components/seo/JsonLd.tsx).
 *
 * JSON-LD needs ABSOLUTE URLs, so every builder returns null while NEXT_PUBLIC_SITE_URL is missing (nothing is
 * rendered; a wrong address is worse than none). Only facts the repo knows are used: no social links, phone
 * numbers, addresses, ratings or reviews.
 * ------------------------------------------------------------------------------------------------------------ */

export type JsonLdData = Record<string, unknown>;

/** Site origin + a path that starts with a slash (e.g. "/en/feed") = the absolute address. */
function absoluteUrl(site: string, path: string): string {
  return `${site}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The organisation behind the site: name, address of the site and logo (public/logo.png). */
export function organizationJsonLd(): JsonLdData | null {
  const site = getSiteUrl();
  if (!site) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "Organization",
    name: SITE_NAME,
    url: site,
    logo: absoluteUrl(site, "/logo.png"),
    inLanguage: [...LOCALES],
  };
}

/** The website in one language. No SearchAction: the site has no search-results page to point to. */
export function websiteJsonLd(locale: Locale): JsonLdData | null {
  const site = getSiteUrl();
  if (!site) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "WebSite",
    name: SITE_NAME,
    url: absoluteUrl(site, localePath(locale)),
    inLanguage: locale,
  };
}

export interface BreadcrumbInput {
  name: string;
  /** Path WITH the language ("/en/authorities"). */
  path: string;
}

/** A breadcrumb trail; positions start at 1 and follow the order given. Null for an empty list. */
export function breadcrumbJsonLd(items: BreadcrumbInput[]): JsonLdData | null {
  const site = getSiteUrl();
  if (!site || items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(site, item.path),
    })),
  };
}

export interface GovernmentOrganizationInput {
  nameEn: string;
  nameUr: string;
  shortName: string;
  /** Path WITH the language of the page that describes this authority ("/en/authorities/kmc"). */
  path: string;
}

/** A public authority: only the names the page already shows (no e-mail, phone or address). */
export function governmentOrganizationJsonLd(locale: Locale, authority: GovernmentOrganizationInput): JsonLdData | null {
  const site = getSiteUrl();
  if (!site) return null;
  const [primary, other] = locale === "ur" ? [authority.nameUr, authority.nameEn] : [authority.nameEn, authority.nameUr];
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "GovernmentOrganization",
    name: primary,
    alternateName: [authority.shortName, other].filter((n) => n && n !== primary),
    url: absoluteUrl(site, authority.path),
  };
}
