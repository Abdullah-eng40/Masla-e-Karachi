import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getHelperProfileResult = vi.fn();
vi.mock("../../src/app/_lib/data", async (orig) => ({
  ...(await orig<typeof import("../../src/app/_lib/data")>()),
  getHelperProfileResult: (...a: unknown[]) => getHelperProfileResult(...a),
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
  getHelperProfileResult.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

const STATIC = [
  { name: "report", path: "report", load: () => import("../../src/app/[locale]/report/page") },
  { name: "app", path: "app", load: () => import("../../src/app/[locale]/app/page") },
  { name: "helpers", path: "helpers", load: () => import("../../src/app/[locale]/helpers/page") },
] as const;

describe("report / app / helpers index: canonical, hreflang, OG, Twitter", () => {
  for (const { name, path, load } of STATIC) {
    for (const locale of ["en", "ur"] as const) {
      it(`/${locale}/${name}`, async () => {
        const { generateMetadata } = await load();
        const md = await generateMetadata({ params: Promise.resolve({ locale }) });
        expect(md.alternates?.canonical).toBe(`/${locale}/${path}`);
        expect(md.alternates?.languages).toEqual({ en: `/en/${path}`, ur: `/ur/${path}`, "x-default": `/en/${path}` });
        const title = md.title as string;
        expect(title.length).toBeLessThanOrEqual(60);
        expect(md.description?.length ?? 0).toBeGreaterThan(0);
        expect(md.description!.length).toBeLessThanOrEqual(160);
        expect(md.openGraph).toMatchObject({ url: `/${locale}/${path}`, title, description: md.description });
        expect(md.twitter).toMatchObject({ card: "summary_large_image" });
        expect(md.robots).toBeUndefined();
      });
    }
  }
});

describe("helpers/[slug] metadata", () => {
  const load = () => import("../../src/app/[locale]/helpers/[slug]/page");
  const profile = (nameEn: string, nameUr = "نام") => ({
    data: { helper: { slug: "ali", nameEn, nameUr, helperType: "ngo" }, solved: [], solvedCount: 7, rejectedCount: 0 },
    unavailable: false,
  });

  it("uses the helper's public name, a factual description and canonical/hreflang", async () => {
    getHelperProfileResult.mockResolvedValue(profile("Ali Welfare"));
    const { generateMetadata } = await load();
    const md = await generateMetadata({ params: Promise.resolve({ locale: "en", slug: "ali" }) });
    expect(md.title).toBe("Ali Welfare | Helpers");
    expect(md.description).toContain("Ali Welfare");
    expect(md.description).toContain("7");
    expect(md.alternates?.canonical).toBe("/en/helpers/ali");
    expect(md.alternates?.languages).toMatchObject({ ur: "/ur/helpers/ali", "x-default": "/en/helpers/ali" });
    expect(md.openGraph).toMatchObject({ url: "/en/helpers/ali" });
    expect(md.robots).toBeUndefined();
  });

  it("uses the Urdu name in /ur", async () => {
    getHelperProfileResult.mockResolvedValue(profile("Ali Welfare", "علی ویلفیئر"));
    const { generateMetadata } = await load();
    const md = await generateMetadata({ params: Promise.resolve({ locale: "ur", slug: "ali" }) });
    expect(String(md.title)).toContain("علی ویلفیئر");
    expect(md.alternates?.canonical).toBe("/ur/helpers/ali");
  });

  it("keeps a very long name within 60 characters", async () => {
    getHelperProfileResult.mockResolvedValue(profile("A".repeat(120)));
    const { generateMetadata } = await load();
    const md = await generateMetadata({ params: Promise.resolve({ locale: "en", slug: "ali" }) });
    expect((md.title as string).length).toBeLessThanOrEqual(60);
  });

  it("not found (or database down): noindex, no canonical", async () => {
    for (const result of [{ data: null, unavailable: false }, { data: null, unavailable: true }]) {
      getHelperProfileResult.mockResolvedValue(result);
      const { generateMetadata } = await load();
      const md = await generateMetadata({ params: Promise.resolve({ locale: "en", slug: "nobody" }) });
      expect(md.robots).toEqual({ index: false, follow: false });
      expect(md.alternates).toBeUndefined();
    }
  });
});
