import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { buildShareContent, buildShareLinks } from "@/components/complaint/share-links";

const base = {
  baseUrl: "https://example.org",
  complaintId: "abc-123",
  categoryLabelEn: "Sewage overflow",
  categoryLabelUr: "گٹر کا پانی",
  areaName: "Gulshan-e-Iqbal, Block 13-D",
};

describe("buildShareContent", () => {
  it("links to the same language the visitor is reading", () => {
    expect(buildShareContent({ ...base, locale: "en" }).url).toBe("https://example.org/en/complaint/abc-123");
    expect(buildShareContent({ ...base, locale: "ur" }).url).toBe("https://example.org/ur/complaint/abc-123");
  });

  it("puts the category and area into the English and Urdu lines", () => {
    const c = buildShareContent({ ...base, locale: "en" });
    expect(c.lineEn).toContain("Sewage overflow");
    expect(c.lineEn).toContain("Gulshan-e-Iqbal");
    expect(c.lineUr).toContain("گٹر کا پانی");
    expect(c.lineUr).toContain("Gulshan-e-Iqbal");
    expect(c.text).toBe(`${c.lineEn}\n${c.lineUr}\n\n${c.url}`);
  });

  it("encodes the complaint id inside the path", () => {
    expect(buildShareContent({ ...base, locale: "en", complaintId: "a b/c" }).url).toBe(
      "https://example.org/en/complaint/a%20b%2Fc",
    );
  });

  it.each(["en", "ur"])("sensitive reports share a generic message only (%s)", (locale) => {
    const c = buildShareContent({ ...base, locale, isSensitive: true });
    expect(c.lineEn).toBe(en.complaint.shareMessageSensitive);
    expect(c.lineUr).toBe(ur.complaint.shareMessageSensitive);
    const links = buildShareLinks(c);
    for (const href of Object.values(links)) {
      const decoded = decodeURIComponent(href);
      expect(decoded).not.toContain("Sewage");
      expect(decoded).not.toContain("Gulshan");
      expect(decoded).not.toContain("گٹر");
    }
  });
});

describe("buildShareLinks", () => {
  const content = buildShareContent({ ...base, locale: "en" });
  const links = buildShareLinks(content);

  it("builds a WhatsApp link with the full text", () => {
    expect(links.whatsapp.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(links.whatsapp.split("text=")[1])).toBe(content.text);
  });

  it("builds a Facebook link with the complaint url", () => {
    const u = new URL(links.facebook);
    expect(u.origin + u.pathname).toBe("https://www.facebook.com/sharer/sharer.php");
    expect(u.searchParams.get("u")).toBe(content.url);
  });

  it("builds an X link with text and url", () => {
    const u = new URL(links.x);
    expect(u.origin + u.pathname).toBe("https://x.com/intent/tweet");
    expect(u.searchParams.get("url")).toBe(content.url);
    expect(u.searchParams.get("text")).toBe(`${content.lineEn}\n${content.lineUr}`);
  });

  it("builds a Telegram link with text and url", () => {
    const u = new URL(links.telegram);
    expect(u.origin + u.pathname).toBe("https://t.me/share/url");
    expect(u.searchParams.get("url")).toBe(content.url);
    expect(u.searchParams.get("text")).toBe(`${content.lineEn}\n${content.lineUr}`);
  });

  it("has no Instagram link (Instagram has no web share link)", () => {
    expect(Object.keys(links).sort()).toEqual(["facebook", "telegram", "whatsapp", "x"]);
  });
});

describe("new share texts", () => {
  it.each([
    ["en", en],
    ["ur", ur],
  ])("%s.json has the new share texts", (_n, messages) => {
    const c = messages.complaint as unknown as Record<string, string>;
    for (const key of ["shareFacebook", "shareX", "shareTelegram", "shareOpen"]) {
      expect(c[key], `complaint.${key}`).toBeTruthy();
    }
  });
});
