import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { generateMetadata } from "../../src/app/[locale]/complaint/[id]/page";

const ID = "11111111-1111-4111-8111-111111111111";
const SENSITIVE_ID = "22222222-2222-4222-8222-222222222222";
const PENDING_ID = "33333333-3333-4333-8333-333333333333";
const REJECTED_ID = "44444444-4444-4444-8444-444444444444";
const RESOLVED_ID = "55555555-5555-4555-8555-555555555555";
const LONG_ID = "66666666-6666-4666-8666-666666666666";
const authority = { id: "a1", slug: "kmc", name_en: "KMC", name_ur: "کے ایم سی", short_name: "KMC" };

const base = {
  authority,
  status: "published",
  resolved_by: null,
  created_at: "2026-09-20T10:00:00Z",
  updated_at: "2026-09-20T10:00:00Z",
  town_name: "Gulshan",
  affected_count: 0,
  latitude: 24.92,
  longitude: 67.09,
  photo_url: "https://cdn.example/photo.jpg",
  video_url: null,
  is_sensitive: false,
};

const normal = { ...base, id: ID, category: "garbage", description: "Garbage pile near the park", area_name: "Block 5, Gulshan" };

const call = (id: string, locale: "en" | "ur" = "en") => generateMetadata({ params: Promise.resolve({ locale, id }) });

beforeEach(() => {
  state.fake = new FakeSupabase().seed("complaints", [
    normal,
    { ...base, id: SENSITIVE_ID, category: "sensitive_activity", description: "Secret details", area_name: "Secret Street 9", is_sensitive: true },
    { ...normal, id: PENDING_ID, status: "pending_review" },
    { ...normal, id: REJECTED_ID, status: "rejected" },
    { ...normal, id: RESOLVED_ID, status: "resolved_department", resolved_by: "department" },
    {
      ...normal,
      id: LONG_ID,
      area_name: "Gulshan-e-Iqbal Block 13-D Near The Big Old Water Tank Behind Main Road",
      description: `  Garbage   pile\nnear the park. Call 0300-1234567 or visit https://example.com/x now. ${"word ".repeat(60)}`,
    },
  ]);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("complaint page metadata", () => {
  it("builds 'Category in area - status' with canonical, hreflang and Open Graph for a public complaint", async () => {
    const md = await call(ID);
    expect(md.title).toBe("Garbage in Block 5, Gulshan - Open");
    expect(md.description).toBe("Garbage pile near the park");
    expect(md.alternates?.canonical).toBe(`/en/complaint/${ID}`);
    expect(md.alternates?.languages).toEqual({
      en: `/en/complaint/${ID}`,
      ur: `/ur/complaint/${ID}`,
      "x-default": `/en/complaint/${ID}`,
    });
    expect(md.openGraph).toMatchObject({ url: `/en/complaint/${ID}`, title: md.title });
    expect(md.robots).toBeUndefined();
  });

  it("builds a natural Urdu title and Urdu canonical", async () => {
    const md = await call(ID, "ur");
    expect(md.title).toBe("Block 5, Gulshan میں کچرا - زیرِ التوا");
    expect(md.alternates?.canonical).toBe(`/ur/complaint/${ID}`);
  });

  it("adds 'Resolved' to the title of a resolved complaint (English and Urdu)", async () => {
    expect(String((await call(RESOLVED_ID)).title)).toContain("Resolved");
    expect(String((await call(RESOLVED_ID, "ur")).title)).toContain("حل شدہ");
  });

  it("keeps the title at 60 characters or less by shortening the area", async () => {
    for (const locale of ["en", "ur"] as const) {
      const title = String((await call(LONG_ID, locale)).title);
      expect(title.length).toBeLessThanOrEqual(60);
      expect(title).toContain("\u2026");
    }
  });

  it("normalises whitespace, strips URLs and phone numbers and truncates a long description", async () => {
    const md = await call(LONG_ID);
    const d = md.description ?? "";
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d).not.toMatch(/\n/);
    expect(d).not.toMatch(/\s{2,}/);
    expect(d).not.toContain("http");
    expect(d).not.toContain("0300");
    expect(d.startsWith("Garbage pile near the park.")).toBe(true);
    expect(d.endsWith("\u2026")).toBe(true);
  });

  it("sensitive complaint: noindex, generic title, no area and no description in any tag", async () => {
    for (const locale of ["en", "ur"] as const) {
      const md = await call(SENSITIVE_ID, locale);
      expect(md.robots).toEqual({ index: false, follow: false });
      const json = JSON.stringify(md);
      expect(json).not.toContain("Secret");
      expect(json).not.toContain("Location withheld");
      expect(json).not.toContain("Gulshan");
    }
    expect(String((await call(SENSITIVE_ID)).title)).toBe("Complaint Detail");
  });

  it("unknown, pending, rejected and invalid ids: 'Complaint not found' with noindex and no canonical", async () => {
    for (const id of [PENDING_ID, REJECTED_ID, "77777777-7777-4777-8777-777777777777", "not-a-uuid"]) {
      const md = await call(id);
      expect(md.title).toBe("Complaint not found");
      expect(md.robots).toEqual({ index: false, follow: false });
      expect(md.alternates).toBeUndefined();
    }
    expect((await call(PENDING_ID, "ur")).title).toBe("شکایت نہیں ملی");
  });

  it("leaves out canonical and hreflang (no wrong address) when NEXT_PUBLIC_SITE_URL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const md = await call(ID);
    expect(md.alternates).toBeUndefined();
    expect(md.title).toBe("Garbage in Block 5, Gulshan - Open");
  });
});
