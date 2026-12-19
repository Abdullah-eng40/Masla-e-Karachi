import type { MetadataRoute } from "next";
import { DEFAULT_LOCALE, LOCALES } from "@/components/layout/locale";
import { getAuthorities, getSitemapComplaints } from "./_lib/data";
import { getSiteUrl } from "./_lib/site";

// Rebuilt at most once an hour.
export const revalidate = 3600;

const STATIC_PATHS = ["", "/feed", "/map", "/rankings", "/authorities", "/success-stories", "/report", "/track", "/about", "/privacy", "/terms", "/contact", "/app", "/helpers"];

/** One entry per language, each pointing at its twin in the other language plus x-default (hreflang). */
function entriesFor(siteUrl: string, path: string, lastModified?: string): MetadataRoute.Sitemap {
  const languages: Record<string, string> = Object.fromEntries(LOCALES.map((l) => [l, `${siteUrl}/${l}${path}`]));
  languages["x-default"] = `${siteUrl}/${DEFAULT_LOCALE}${path}`;
  return LOCALES.map((l) => ({
    url: `${siteUrl}/${l}${path}`,
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  }));
}

/** A readable date becomes an ISO string; anything else is left out (a wrong date is worse than none). */
function toIsoDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  // Without NEXT_PUBLIC_SITE_URL we cannot write correct absolute links, so publish none.
  if (!siteUrl) return [];

  // The database may be slow or down: each list falls back to empty on its own, so the static pages are always listed.
  const [authoritiesResult, complaintsResult] = await Promise.allSettled([getAuthorities(), getSitemapComplaints(1000)]);
  const authorities = authoritiesResult.status === "fulfilled" ? authoritiesResult.value : [];
  const complaints = complaintsResult.status === "fulfilled" ? complaintsResult.value : [];

  // getSitemapComplaints() returns public, non-sensitive complaints only. Each id is listed once.
  const seenComplaints = new Set<string>();
  const complaintEntries = complaints.flatMap((c) => {
    if (!c.id || seenComplaints.has(c.id)) return [];
    seenComplaints.add(c.id);
    return entriesFor(siteUrl, `/complaint/${encodeURIComponent(c.id)}`, toIsoDate(c.updatedAt));
  });

  return [
    ...STATIC_PATHS.flatMap((path) => entriesFor(siteUrl, path)),
    ...authorities.filter((a) => a.slug).flatMap((a) => entriesFor(siteUrl, `/authorities/${encodeURIComponent(a.slug)}`)),
    ...complaintEntries,
  ];
}
