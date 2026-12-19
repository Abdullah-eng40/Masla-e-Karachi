import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { formatMessage } from "@/messages";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const areaPage = read("src/app/[locale]/areas/[slug]/page.tsx");
const authorityPage = read("src/app/[locale]/authorities/[slug]/page.tsx");

describe("T12 area + authority landing pages", () => {
  it("both pages build metadata with buildPageMetadata and noindex,follow for thin pages", () => {
    for (const page of [areaPage, authorityPage]) {
      expect(page).toContain("buildPageMetadata(");
      expect(page).toContain("robots: { index: false, follow: true }");
    }
    expect(areaPage).toContain("a.metaTitle");
    expect(authorityPage).toContain("a.metaTitle");
  });

  it("area intro, how-to (links to /report and /track) and 3 FAQ answers are rendered", () => {
    for (const key of ["introEmpty", "introWithData", "howBody", "faq1Q", "faq2Q", "faq3Q"]) expect(areaPage).toContain(`a.${key}`);
    expect(areaPage).toContain("/${locale}/report");
    expect(areaPage).toContain("/${locale}/track");
  });

  it("authority intro, how-to (links to /report and /track) and 3 FAQ answers are rendered", () => {
    for (const key of ["introFull", "introNone", "howBody", "faq1Q", "faq2Q", "faq3Q"]) expect(authorityPage).toContain(`a.${key}`);
    expect(authorityPage).toContain("/${locale}/report");
    expect(authorityPage).toContain("/${locale}/track");
  });

  it("no FAQ schema, phone numbers or office hours were added", () => {
    for (const page of [areaPage, authorityPage]) {
      expect(page).not.toContain("FAQPage");
      expect(page).not.toMatch(/office hours|helpline|phone/i);
    }
  });

  it("area texts fill every placeholder with real numbers in both languages", () => {
    for (const m of [en, ur]) {
      const a = m.areas;
      const counts = { area: "Gulshan-e-Iqbal", total: "12", resolved: "5", open: "7", categories: "X", authorities: "KMC" };
      for (const key of ["introWithData", "introNoCategories", "introEmpty", "faq1A", "faq1None", "faq2A", "faq2None", "metaDesc", "metaDescEmpty", "metaTitle"] as const) {
        const text = formatMessage(a[key], counts);
        expect(text, key).not.toMatch(/\{\w+\}/);
        if (a[key].includes("{area}")) expect(text).toContain("Gulshan-e-Iqbal");
      }
      expect(formatMessage(a.metaDesc, counts)).toContain("12");
    }
  });

  it("authority texts fill every placeholder, including the numbers in the description", () => {
    for (const m of [en, ur]) {
      const a = m.authorities;
      const v = { name: "KMC", short: "KMC", categories: "Garbage", received: "40", resolved: "10", percent: "25", open: "20", overdue: "3", days: "4" };
      for (const key of ["introFull", "introAvg", "introNone", "introCategoriesOnly", "howTitle", "howBody", "faq1Q", "faq1A", "faq2Q", "faq2A", "faq3Q", "metaTitle", "metaDesc", "metaDescEmpty"] as const) {
        expect(formatMessage(a[key], v), key).not.toMatch(/\{\w+\}/);
      }
      expect(formatMessage(a.metaDesc, v)).toContain("40");
    }
  });
});
