import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getAuthorities = vi.fn();
const getSitemapComplaints = vi.fn();

vi.mock("@/app/_lib/data", () => ({
  getAuthorities: () => getAuthorities(),
  getSitemapComplaints: (limit?: number) => getSitemapComplaints(limit),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SITE = "https://example.test";

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

/** The disallow list of the first (and only) robots rule. */
function disallowList(result: ReturnType<typeof robots> = robots()): string[] {
  const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
  return ([] as string[]).concat(rule?.disallow ?? []);
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  getAuthorities.mockResolvedValue([{ slug: "kmc" }, { slug: "ksb" }]);
  getSitemapComplaints.mockResolvedValue([
    { id: "11111111-1111-4111-8111-111111111111", updatedAt: "2026-05-01T10:00:00.000Z" },
    { id: "22222222-2222-4222-8222-222222222222", updatedAt: "not a date" },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("sitemap.xml", () => {
  it("is empty when NEXT_PUBLIC_SITE_URL is empty or invalid (no wrong absolute links)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(await sitemap()).toEqual([]);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");
    expect(await sitemap()).toEqual([]);
  });

  it("lists static pages, authorities and public complaints in both languages", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    for (const lang of ["en", "ur"]) {
      expect(urls).toContain(`${SITE}/${lang}`);
      expect(urls).toContain(`${SITE}/${lang}/feed`);
      expect(urls).toContain(`${SITE}/${lang}/about`);
      expect(urls).toContain(`${SITE}/${lang}/authorities/kmc`);
      expect(urls).toContain(`${SITE}/${lang}/complaint/11111111-1111-4111-8111-111111111111`);
    }
  });

  it("every entry points at its twin in the other language and at x-default (English)", async () => {
    const entries = await sitemap();
    for (const entry of entries) {
      const languages = entry.alternates?.languages ?? {};
      expect(Object.keys(languages).sort()).toEqual(["en", "ur", "x-default"]);
      expect(languages["x-default"]).toBe(languages.en);
      expect(entry.url === languages.en || entry.url === languages.ur).toBe(true);
    }
  });

  it("keeps a valid last-modified date and drops an unreadable one", async () => {
    const entries = await sitemap();
    const good = entries.find((e) => e.url.endsWith("/en/complaint/11111111-1111-4111-8111-111111111111"));
    const bad = entries.find((e) => e.url.endsWith("/en/complaint/22222222-2222-4222-8222-222222222222"));
    expect(good?.lastModified).toBe("2026-05-01T10:00:00.000Z");
    expect(bad).toBeDefined();
    expect(bad?.lastModified).toBeUndefined();
  });

  it("lists each complaint once", async () => {
    getSitemapComplaints.mockResolvedValue([
      { id: "a1", updatedAt: "2026-05-01T10:00:00.000Z" },
      { id: "a1", updatedAt: "2026-05-02T10:00:00.000Z" },
    ]);
    const urls = (await sitemap()).map((e) => e.url).filter((u) => u.endsWith("/en/complaint/a1"));
    expect(urls).toHaveLength(1);
  });

  it("still lists the static pages when the database is down", async () => {
    getAuthorities.mockRejectedValue(new Error("timed out after 5000ms"));
    getSitemapComplaints.mockRejectedValue(new Error("fetch failed"));
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(`${SITE}/en`);
    expect(urls).toContain(`${SITE}/ur/helpers`);
    expect(urls.some((u) => u.includes("/complaint/"))).toBe(false);
    expect(urls.some((u) => u.includes("/authorities/"))).toBe(false);
  });

  it("one failing list does not remove the other", async () => {
    getSitemapComplaints.mockRejectedValue(new Error("fetch failed"));
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(`${SITE}/en/authorities/kmc`);
  });

  it("the complaint list comes from a query that leaves out sensitive and non-public complaints", () => {
    const data = read("src/app/_lib/data.ts");
    const start = data.indexOf("export async function getSitemapComplaints");
    const body = data.slice(start, start + 900);
    expect(body).toContain('.in("status", PUBLIC_STATUSES)');
    expect(body).toContain('.eq("is_sensitive", false)');
  });

  it("revalidates every hour", () => {
    expect(read("src/app/sitemap.ts")).toMatch(/export const revalidate = 3600;/);
  });
});

describe("robots.txt", () => {
  it("allows the site, blocks the api, staff and private pages, and points to the sitemap", () => {
    const result = robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.userAgent).toBe("*");
    expect(rule?.allow).toBe("/");
    const disallow = ([] as string[]).concat(rule?.disallow ?? []);
    for (const path of ["/api/", "/admin", "/official", "/en/admin", "/ur/admin", "/en/official", "/ur/official"]) {
      expect(disallow).toContain(path);
    }
    for (const lang of ["en", "ur"]) {
      for (const page of ["notifications", "my-complaints", "settings"]) expect(disallow).toContain(`/${lang}/${page}`);
    }
    expect(result.sitemap).toBe(`${SITE}/sitemap.xml`);
  });

  it("never lets a crawler fetch a link that carries a tracking code", () => {
    const disallow = disallowList();
    expect(disallow).toContain("/*?code=");
    expect(disallow).toContain("/*&code=");
  });

  it("does not block public pages", () => {
    const disallow = disallowList();
    for (const page of ["/en", "/en/feed", "/en/map", "/en/rankings", "/en/report", "/en/track", "/en/app", "/en/complaint/x"]) {
      expect(disallow.some((blocked) => !blocked.includes("*") && page.startsWith(blocked))).toBe(false);
    }
  });

  it("has no sitemap line when NEXT_PUBLIC_SITE_URL is empty, and still blocks the private paths", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const result = robots();
    expect(result.sitemap).toBeUndefined();
    expect(disallowList(result)).toContain("/api/");
  });
});

describe("no domain name written in the SEO code", () => {
  it("sitemap.ts, robots.ts and seo.ts read the address from NEXT_PUBLIC_SITE_URL only", () => {
    for (const file of ["src/app/sitemap.ts", "src/app/robots.ts", "src/app/_lib/seo.ts"]) {
      expect(read(file)).not.toMatch(/https?:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|pk|org|net|app|io)\b/i);
    }
  });
});
