import { afterEach, describe, expect, it, vi } from "vitest";

// Importing the page modules pulls in React components; only generateMetadata is called here.
const PAGES = [
  { name: "about", load: () => import("../../src/app/[locale]/about/page") },
  { name: "privacy", load: () => import("../../src/app/[locale]/privacy/page") },
  { name: "terms", load: () => import("../../src/app/[locale]/terms/page") },
  { name: "contact", load: () => import("../../src/app/[locale]/contact/page") },
  { name: "track", load: () => import("../../src/app/[locale]/track/page") },
] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("info pages: canonical, hreflang, Open Graph, Twitter", () => {
  for (const { name, load } of PAGES) {
    for (const locale of ["en", "ur"] as const) {
      it(`/${locale}/${name} has full metadata with a title of at most 60 and a description of at most 160 characters`, async () => {
        vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
        const { generateMetadata } = await load();
        const md = await generateMetadata({ params: Promise.resolve({ locale }) });

        expect(md.alternates?.canonical).toBe(`/${locale}/${name}`);
        expect(md.alternates?.languages).toEqual({
          en: `/en/${name}`,
          ur: `/ur/${name}`,
          "x-default": `/en/${name}`,
        });
        const title = md.title as string;
        expect(title.length).toBeGreaterThan(0);
        expect(title.length).toBeLessThanOrEqual(60);
        expect((md.description ?? "").length).toBeGreaterThan(0);
        expect((md.description ?? "").length).toBeLessThanOrEqual(160);
        expect(md.openGraph).toMatchObject({ url: `/${locale}/${name}`, title, description: md.description });
        expect(md.twitter).toMatchObject({ card: "summary_large_image", title, description: md.description });
      });
    }
  }

  it("titles are unique per page", async () => {
    const titles = new Set<string>();
    for (const { load } of PAGES) {
      const { generateMetadata } = await load();
      titles.add((await generateMetadata({ params: Promise.resolve({ locale: "en" }) })).title as string);
    }
    expect(titles.size).toBe(PAGES.length);
  });

  it("track stays indexable (follow off) and its canonical never contains the tracking code", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    const { generateMetadata } = await import("../../src/app/[locale]/track/page");
    const md = await generateMetadata({ params: Promise.resolve({ locale: "en" }) });
    expect(md.robots).toEqual({ index: true, follow: false });
    expect(JSON.stringify(md)).not.toMatch(/code=|MEK-/i);
    expect(md.alternates?.canonical).toBe("/en/track");
  });

  it("info pages other than track keep the default (indexable) robots", async () => {
    for (const { name, load } of PAGES) {
      if (name === "track") continue;
      const { generateMetadata } = await load();
      const md = await generateMetadata({ params: Promise.resolve({ locale: "en" }) });
      expect(md.robots).toBeUndefined();
    }
  });
});
