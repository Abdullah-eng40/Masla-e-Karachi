import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAlternates, buildPageMetadata, localePath, OG_LOCALE, SITE_NAME } from "../../src/app/_lib/seo";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("localePath", () => {
  it("puts the language in front and never leaves a trailing slash", () => {
    expect(localePath("en", "/feed")).toBe("/en/feed");
    expect(localePath("ur", "feed")).toBe("/ur/feed");
    expect(localePath("en", "/feed/")).toBe("/en/feed");
    expect(localePath("en", "//authorities//kmc//")).toBe("/en/authorities/kmc");
  });

  it("the home page is just the language", () => {
    expect(localePath("en", "")).toBe("/en");
    expect(localePath("ur", "/")).toBe("/ur");
    expect(localePath("ur")).toBe("/ur");
  });

  it("drops a query string or hash", () => {
    expect(localePath("en", "/feed?sort=new#top")).toBe("/en/feed");
  });
});

describe("buildAlternates", () => {
  it("gives the page in both languages, the canonical of this language and x-default = English", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    expect(buildAlternates("ur", "/x")).toEqual({
      canonical: "/ur/x",
      languages: { en: "/en/x", ur: "/ur/x", "x-default": "/en/x" },
    });
    expect(buildAlternates("en", "/x")?.canonical).toBe("/en/x");
  });

  it("has no double or trailing slash for the home page or a path with slashes", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    const home = buildAlternates("en", "");
    expect(home).toEqual({ canonical: "/en", languages: { en: "/en", ur: "/ur", "x-default": "/en" } });
    const urls = Object.values(buildAlternates("ur", "/feed/")!.languages).concat(buildAlternates("ur", "/feed/")!.canonical);
    for (const url of urls) {
      expect(url).not.toMatch(/\/\/|\/$/);
    }
  });

  it("is undefined (and does not throw) when NEXT_PUBLIC_SITE_URL is missing or invalid", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(() => buildAlternates("en", "/x")).not.toThrow();
    expect(buildAlternates("en", "/x")).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");
    expect(buildAlternates("ur", "/x")).toBeUndefined();
  });
});

describe("buildPageMetadata", () => {
  const input = { locale: "en" as const, path: "/feed", title: "Feed", description: "All reports." };

  it("fills title, description, alternates, openGraph and twitter", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    const m = buildPageMetadata(input);
    expect(m.title).toBe("Feed");
    expect(m.description).toBe("All reports.");
    expect(m.alternates).toMatchObject({ canonical: "/en/feed", languages: { en: "/en/feed", ur: "/ur/feed", "x-default": "/en/feed" } });
    expect(m.openGraph).toMatchObject({
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      alternateLocale: ["ur_PK"],
      url: "/en/feed",
      title: "Feed",
      description: "All reports.",
    });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Feed", description: "All reports." });
    expect(m.robots).toBeUndefined();
  });

  it("uses ur_PK for Urdu with en_US as the alternate", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    const m = buildPageMetadata({ ...input, locale: "ur" });
    expect(m.openGraph).toMatchObject({ locale: OG_LOCALE.ur, alternateLocale: [OG_LOCALE.en], url: "/ur/feed" });
  });

  it("noindex gives robots index:false", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    expect(buildPageMetadata({ ...input, noindex: true }).robots).toMatchObject({ index: false });
  });

  it("titleAbsolute skips the layout title template", () => {
    expect(buildPageMetadata({ ...input, titleAbsolute: true }).title).toEqual({ absolute: "Feed" });
  });

  it("an image is passed to openGraph and twitter; without one the route's own picture is used", () => {
    expect(buildPageMetadata({ ...input, image: "/pic.png" }).openGraph).toMatchObject({ images: ["/pic.png"] });
    expect(buildPageMetadata({ ...input, image: "/pic.png" }).twitter).toMatchObject({ images: ["/pic.png"] });
    const plain = buildPageMetadata(input);
    expect(plain.openGraph).not.toHaveProperty("images");
    expect(plain.twitter).not.toHaveProperty("images");
  });

  it("without a site URL it leaves out canonical, hreflang and og:url and does not throw", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    let m: ReturnType<typeof buildPageMetadata> | undefined;
    expect(() => {
      m = buildPageMetadata(input);
    }).not.toThrow();
    expect(m?.alternates).toBeUndefined();
    expect(m?.openGraph).not.toHaveProperty("url");
    expect(m?.openGraph).toMatchObject({ siteName: SITE_NAME });
  });
});

describe("home page and layout wiring", () => {
  const page = read("src/app/[locale]/page.tsx");
  const layout = read("src/app/[locale]/layout.tsx");
  const home = (lang: "en" | "ur") => {
    const block = page.match(new RegExp(`${lang}: \\{\\s*title:\\s*"([^"]+)",\\s*description:\\s*"([^"]+)"`, "s"));
    expect(block, lang).not.toBeNull();
    return { title: block![1], description: block![2] };
  };

  it("exports generateMetadata for the home page, built with buildPageMetadata and an absolute title", () => {
    expect(page).toContain("export async function generateMetadata");
    expect(page).toContain("buildPageMetadata(");
    expect(page).toContain("titleAbsolute: true");
  });

  it("English home title is under 60 characters and the description is 150-160", () => {
    const { title, description } = home("en");
    expect(title.length).toBeLessThan(60);
    expect(title).toContain("Karachi");
    expect(description.length).toBeGreaterThanOrEqual(150);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toContain("Masla batao, hisaab lo");
    for (const word of ["Karachi", "KMC", "water", "electricity", "gas", "road", "anonymous"]) {
      expect(description.toLowerCase()).toContain(word.toLowerCase());
    }
  });

  it("Urdu home title is under 60 characters, description 70-160, and it is not the English text", () => {
    const { title, description } = home("ur");
    expect(title.length).toBeLessThan(60);
    expect(description.length).toBeGreaterThanOrEqual(70);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toMatch(/[\u0600-\u06FF]/);
    expect(description).not.toMatch(/[A-Za-z]/);
    expect(title).not.toBe(home("en").title);
  });

  it("the two home titles differ from the layout default (each page has its own)", () => {
    expect(layout).not.toContain(home("en").title);
  });

  it("the layout gives every page default openGraph, twitter card, applicationName and robots", () => {
    expect(layout).toContain("siteName: SITE_NAME");
    expect(layout).toContain('card: "summary_large_image"');
    expect(layout).toContain("applicationName: SITE_NAME");
    expect(layout).toContain("robots: { index: true, follow: true }");
    expect(layout).toContain("template:"); // the title template stays
    expect(layout).not.toMatch(/keywords\s*:/); // no keywords meta tag (ignored by Google)
  });

  it("no domain is hard-coded in the SEO files", () => {
    for (const file of ["src/app/_lib/seo.ts", "src/app/[locale]/opengraph-image.tsx"]) {
      expect(read(file)).not.toMatch(/https?:\/\/(?!www\.w3\.org)[a-z0-9.-]+\.[a-z]{2,}/i);
    }
  });
});

describe("default share picture route", () => {
  const og = read("src/app/[locale]/opengraph-image.tsx");

  it("is a 1200x630 PNG on the site palette", () => {
    expect(og).toContain("width: 1200, height: 630");
    expect(og).toContain('contentType = "image/png"');
    expect(og).toContain("#0C1010");
    expect(og).toContain("#C3FF01");
  });

  it("never passes an undefined fontFamily to the image engine (it crashes) and never passes a WOFF2 font", () => {
    expect(og).not.toMatch(/fontFamily:\s*rtl\s*\?[^:]*:\s*undefined/);
    expect(og).toContain('"wOF2"');
  });

  it("has an English fallback when the Urdu font cannot be used", () => {
    expect(og).toContain('drawCard("en", logo, null)');
    expect(og).toContain("catch");
  });
});
