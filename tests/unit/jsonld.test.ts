import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JsonLd, { serializeJsonLd } from "../../src/components/seo/JsonLd";
import {
  breadcrumbJsonLd,
  governmentOrganizationJsonLd,
  organizationJsonLd,
  websiteJsonLd,
} from "../../src/app/_lib/seo";
import { readFileSync } from "node:fs";
import path from "node:path";

const render = (data: Record<string, unknown> | null) => renderToStaticMarkup(createElement(JsonLd, { data }));
const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test"));
afterEach(() => vi.unstubAllEnvs());

describe("serializeJsonLd / <JsonLd>", () => {
  const evil = '</script><img src=x onerror=alert(1)> & <!-- \u2028';

  it("escapes <, > and & so a name can never close the script tag", () => {
    const out = serializeJsonLd({ name: evil });
    expect(out).not.toMatch(/[<>&]/);
    expect(out).not.toContain(" ");
    expect(JSON.parse(out)).toEqual({ name: evil }); // still valid JSON, same meaning
  });

  it("renders exactly one ld+json script and the hostile text stays inside it", () => {
    const html = render({ "@type": "Thing", name: evil });
    expect(html.startsWith('<script type="application/ld+json">')).toBe(true);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain("<img");
  });

  it("renders nothing for null", () => {
    expect(render(null)).toBe("");
  });
});

describe("builders", () => {
  it("organization: name, url, absolute logo, languages; nothing invented", () => {
    const o = organizationJsonLd()!;
    expect(o).toMatchObject({
      "@type": "Organization",
      name: "Masla-e-Karachi",
      url: "https://example.test",
      logo: "https://example.test/logo.png",
      inLanguage: ["en", "ur"],
    });
    for (const key of ["sameAs", "telephone", "address", "email", "aggregateRating", "review"]) expect(o).not.toHaveProperty(key);
  });

  it("website: url and language per locale", () => {
    expect(websiteJsonLd("ur")).toMatchObject({ "@type": "WebSite", url: "https://example.test/ur", inLanguage: "ur" });
    expect(websiteJsonLd("en")).toMatchObject({ url: "https://example.test/en", inLanguage: "en" });
  });

  it("breadcrumb: positions start at 1, urls are absolute", () => {
    const b = breadcrumbJsonLd([
      { name: "Home", path: "/en" },
      { name: "Authorities", path: "/en/authorities" },
      { name: "KMC", path: "/en/authorities/kmc" },
    ])!;
    const list = b.itemListElement as { position: number; name: string; item: string }[];
    expect(list.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(list[2]).toMatchObject({ name: "KMC", item: "https://example.test/en/authorities/kmc" });
    expect(breadcrumbJsonLd([])).toBeNull();
  });

  it("government organization: names and url only", () => {
    const g = governmentOrganizationJsonLd("ur", { nameEn: "Karachi Municipal", nameUr: "کے ایم سی", shortName: "KMC", path: "/ur/authorities/kmc" })!;
    expect(g).toMatchObject({
      "@type": "GovernmentOrganization",
      name: "کے ایم سی",
      alternateName: ["KMC", "Karachi Municipal"],
      url: "https://example.test/ur/authorities/kmc",
    });
    expect(Object.keys(g).sort()).toEqual(["@context", "@type", "alternateName", "name", "url"]);
  });

  it("every builder returns null (nothing rendered) when the site URL is missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(organizationJsonLd()).toBeNull();
    expect(websiteJsonLd("en")).toBeNull();
    expect(breadcrumbJsonLd([{ name: "Home", path: "/en" }])).toBeNull();
    expect(governmentOrganizationJsonLd("en", { nameEn: "A", nameUr: "ا", shortName: "A", path: "/en/authorities/a" })).toBeNull();
    expect(render(organizationJsonLd())).toBe("");
  });
});

describe("wiring", () => {
  it("the locale layout renders Organization + WebSite once", () => {
    const layout = read("src/app/[locale]/layout.tsx");
    expect(layout.match(/<JsonLd data=\{organizationJsonLd\(\)\}/g)).toHaveLength(1);
    expect(layout.match(/<JsonLd data=\{websiteJsonLd\(locale\)\}/g)).toHaveLength(1);
  });

  it("the authority page renders a breadcrumb and a GovernmentOrganization", () => {
    const page = read("src/app/[locale]/authorities/[slug]/page.tsx");
    expect(page).toContain("breadcrumbJsonLd(");
    expect(page).toContain("governmentOrganizationJsonLd(");
  });

  it("no complaint page, review or FAQ markup was added", () => {
    const all = ["src/app/_lib/seo.ts", "src/components/seo/JsonLd.tsx"].map(read).join("\n");
    for (const banned of ["AggregateRating", '"Review"', "NewsArticle", "FAQPage"]) expect(all).not.toContain(banned);
    expect(read("src/app/[locale]/complaint/[id]/page.tsx")).not.toContain("JsonLd");
  });
});
