import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { getComplaintPage } from "@/app/_lib/data";

const row = (n: number, affected: number, createdAt: string) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  category: "garbage",
  area_name: "Gulshan",
  town_name: "Gulshan Town",
  photo_url: null,
  status: "published",
  resolved_by: null,
  created_at: createdAt,
  is_overdue: false,
  affected_count: affected,
  is_sensitive: false,
  authority: null,
});

let fake: FakeSupabase;
beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
});

describe("feed sort: most affected", () => {
  it("puts the highest affected count first", async () => {
    fake.seed("complaints", [row(1, 2, "2026-09-03T00:00:00Z"), row(2, 9, "2026-09-01T00:00:00Z"), row(3, 5, "2026-09-02T00:00:00Z")]);
    const page = await getComplaintPage({ sort: "affected" });
    expect(page.items.map((i) => i.id.slice(-1))).toEqual(["2", "3", "1"]);
  });

  it("on equal counts the newest complaint comes first", async () => {
    // ids are chosen so that the id tie-breaker alone would give the OPPOSITE order.
    fake.seed("complaints", [row(1, 4, "2026-09-03T00:00:00Z"), row(2, 4, "2026-09-01T00:00:00Z"), row(3, 4, "2026-09-02T00:00:00Z")]);
    const page = await getComplaintPage({ sort: "affected" });
    expect(page.items.map((i) => i.id.slice(-1))).toEqual(["1", "3", "2"]);
  });

  it("the default (newest) order is unchanged", async () => {
    fake.seed("complaints", [row(1, 9, "2026-09-01T00:00:00Z"), row(2, 0, "2026-09-03T00:00:00Z")]);
    const page = await getComplaintPage({});
    expect(page.items.map((i) => i.id.slice(-1))).toEqual(["2", "1"]);
  });
});

describe("responsibleWhy message", () => {
  it("exists in both languages with the same placeholders", async () => {
    const en = (await import("@/messages/en.json")).default.complaint.responsibleWhy;
    const ur = (await import("@/messages/ur.json")).default.complaint.responsibleWhy;
    const ph = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    expect(ph(en)).toEqual(["authority", "category", "place"]);
    expect(ph(ur)).toEqual(ph(en));
  });
});
