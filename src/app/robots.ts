import type { MetadataRoute } from "next";
import { getSiteUrl } from "./_lib/site";

// Pages that make no sense in a search engine (private to the visitor, or staff-only).
const PRIVATE_PATHS = ["admin", "official", "notifications", "my-complaints", "settings"];

// "/admin" without a language is redirected to /en/admin or /ur/admin, so both forms are blocked.
const PREFIXES = ["", "/en", "/ur"];

// A tracking code in the address (?code=...) belongs to the reporter alone: crawlers must never fetch such a link.
const TRACKING_CODE_QUERIES = ["/*?code=", "/*&code="];

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          ...PREFIXES.flatMap((prefix) => PRIVATE_PATHS.map((path) => `${prefix}/${path}`)),
          ...TRACKING_CODE_QUERIES,
        ],
      },
    ],
    ...(siteUrl ? { sitemap: `${siteUrl}/sitemap.xml` } : {}),
  };
}
