import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("T13 headings, pagination and 404", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("header components render exactly one h1 and no h2+ headings", () => {
    for (const f of ["src/app/_components/PageHeader.tsx", "src/app/_components/PageHero.tsx"]) {
      const src = read(f);
      expect(src.match(/<h1[\s>]/g)?.length, f).toBe(1);
      expect(src).not.toMatch(/<h[2-6][\s>]/);
    }
    // redesign: the feed header is the shared PageHero (which owns the single h1), so the page itself adds none
    expect(read("src/app/[locale]/feed/page.tsx")).toContain("<PageHero");
    expect(read("src/app/[locale]/feed/page.tsx").match(/<h1[\s>]/g)).toBeNull();
    expect(read("src/app/[locale]/feed/page.tsx")).toContain('<h2 className="sr-only">');
    expect(read("src/app/[locale]/not-found.tsx").match(/<h1[\s>]/g)?.length).toBe(1);
  });

  it("catch-all route calls notFound() so the status is 404", () => {
    expect(read("src/app/[locale]/[...rest]/page.tsx")).toMatch(/notFound\(\);/);
  });

  it("not-found page is noindex and offers helpful links", () => {
    const src = read("src/app/[locale]/not-found.tsx");
    expect(src).toContain('name="robots" content="noindex"');
    for (const p of ["/feed", "/map", "/rankings", "/report", "/track"]) expect(src).toContain(p);
  });

  it("pagination has rel prev/next, aria-current and real links", () => {
    const src = read("src/app/_components/Pagination.tsx");
    expect(src).toContain('rel="prev"');
    expect(src).toContain('rel="next"');
    expect(src).toContain('aria-current="page"');
    expect(src).toContain("<Link href={hrefForPage(");
  });

  describe("feed metadata", () => {
    const run = async (query: Record<string, string | undefined>, locale = "en") => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
      const { generateMetadata } = await import("@/app/[locale]/feed/page");
      return generateMetadata({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(query as Record<string, string>) });
    };

    it("clean feed and page 1 are indexable with the clean canonical", async () => {
      for (const q of [{}, { page: "1" }, { page: "abc" }]) {
        const meta = await run(q);
        expect(meta.alternates?.canonical).toBe("/en/feed");
        expect(meta.robots).toBeUndefined();
      }
    });

    it("?sort= variants are noindex,follow with the clean canonical (even with page)", async () => {
      for (const q of [{ sort: "affected" }, { sort: "newest" }, { sort: "overdue", page: "3" }]) {
        const meta = await run(q);
        expect(meta.robots).toEqual({ index: false, follow: true });
        expect(meta.alternates?.canonical).toBe("/en/feed");
      }
    });

    it("page>=2 is indexable with a self canonical containing only ?page=N", async () => {
      const meta = await run({ page: "3" }, "ur");
      expect(meta.robots).toBeUndefined();
      expect(meta.alternates?.canonical).toBe("/ur/feed?page=3");
      expect(meta.openGraph?.url).toBe("/ur/feed?page=3");
      expect(meta.alternates?.languages).toMatchObject({ en: "/en/feed?page=3", ur: "/ur/feed?page=3" });
    });

    it("filter/search variants keep the clean canonical", async () => {
      const meta = await run({ category: "garbage", page: "2" });
      expect(meta.alternates?.canonical).toBe("/en/feed");
    });
  });
});
