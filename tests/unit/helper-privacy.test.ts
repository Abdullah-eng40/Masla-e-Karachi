import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { getComplaintById, getHelperProfileResult } from "@/app/_lib/data";
import { mapComplaintRow, type ComplaintRow } from "@/lib/complaint-mapper";
import { loadComplaintHelperInfo, loadHelperSummaries } from "@/lib/helper-public";
import type { HelperSummary } from "@/components/complaint/types";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const H1 = "11111111-0000-4000-8000-000000000001";
const H_OFF = "11111111-0000-4000-8000-000000000002";
const H_UNVERIFIED = "11111111-0000-4000-8000-000000000003";
const C_DONE = "cccccccc-0000-4000-8000-000000000001";
const C_SENSITIVE = "cccccccc-0000-4000-8000-000000000002";
const C_OPEN = "cccccccc-0000-4000-8000-000000000003";
const C_DEPT = "cccccccc-0000-4000-8000-000000000004";
const TOKEN_HASH = "deadbeef".repeat(8);
const FUTURE = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString();
const PAST = new Date(Date.now() - 1000).toISOString();

const helper: HelperSummary = { slug: "green-karachi", nameEn: "Green Karachi", nameUr: "گرین کراچی", helperType: "ngo", isNew: true };
const claim = { helper, expiresAt: FUTURE };

const baseRow: ComplaintRow = {
  id: C_DONE,
  category: "garbage",
  description: "d",
  area_name: "a",
  town_name: "t",
  latitude: 1,
  longitude: 2,
  photo_url: "p",
  status: "resolved_community",
  resolved_by: "community",
  created_at: "2026-01-01T00:00:00Z",
  authority: null,
};

let fake: FakeSupabase;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  // The profile rows carry extra columns on purpose: they must never reach a public answer.
  fake.seed("helper_profiles", [
    { id: H1, slug: "green-karachi", name_en: "Green Karachi", name_ur: "گرین کراچی", helper_type: "ngo", is_verified: true, is_active: true, phone: "0300-1234567", email: "x@example.org" },
    { id: H_OFF, slug: "switched-off", name_en: "Switched Off", name_ur: "بند", helper_type: "individual", is_verified: true, is_active: false },
    { id: H_UNVERIFIED, slug: "not-yet", name_en: "Not Yet", name_ur: "ابھی نہیں", helper_type: "individual", is_verified: false, is_active: true },
  ]);
  fake.seed("helper_credentials", [{ id: "k1", helper_id: H1, token_hash: TOKEN_HASH, is_active: true }]);
  const complaint = { category: "garbage", description: "d", area_name: "a", town_name: "t", latitude: 1, longitude: 2, photo_url: "p", is_duplicate_of: null, verification_round: 0 };
  fake.seed("complaints", [
    { id: C_DONE, ...complaint, status: "resolved_community", is_sensitive: false, solved_by_helper_id: H1, resolved_at: "2026-02-01T00:00:00Z", created_at: "2026-01-01T00:00:00Z" },
    { id: C_SENSITIVE, ...complaint, status: "resolved_community", is_sensitive: true, solved_by_helper_id: H1, resolved_at: "2026-02-02T00:00:00Z", created_at: "2026-01-01T00:00:00Z" },
    { id: C_OPEN, ...complaint, status: "published", is_sensitive: false, solved_by_helper_id: null, created_at: "2026-01-01T00:00:00Z" },
    { id: C_DEPT, ...complaint, status: "resolved_department", is_sensitive: false, solved_by_helper_id: null, created_at: "2026-01-01T00:00:00Z" },
  ]);
});

describe("mapComplaintRow: helper rules", () => {
  it("the credit shows ONLY on resolved_community", () => {
    expect(mapComplaintRow(baseRow, undefined, { solvedBy: helper }).solvedBy).toEqual(helper);
    for (const status of ["published", "in_progress", "citizen_fix_pending_verification", "resolved_department", "reopened"]) {
      expect(mapComplaintRow({ ...baseRow, status }, undefined, { solvedBy: helper }).solvedBy, status).toBeNull();
    }
  });

  it("the banner shows only while the problem is open or its fix is being checked", () => {
    for (const status of ["published", "in_progress", "reopened", "citizen_fix_pending_verification"]) {
      expect(mapComplaintRow({ ...baseRow, status }, undefined, { activeClaim: claim }).activeClaim, status).toEqual(claim);
    }
    for (const status of ["resolved_community", "resolved_department"]) {
      expect(mapComplaintRow({ ...baseRow, status }, undefined, { activeClaim: claim }).activeClaim, status).toBeNull();
    }
  });

  it("a sensitive complaint always gets null for both", () => {
    for (const status of ["published", "citizen_fix_pending_verification", "resolved_community"]) {
      const mapped = mapComplaintRow({ ...baseRow, status, is_sensitive: true }, undefined, { solvedBy: helper, activeClaim: claim });
      expect(mapped.solvedBy).toBeNull();
      expect(mapped.activeClaim).toBeNull();
    }
  });

  it("without helper info both are null (nothing changes for old callers)", () => {
    const mapped = mapComplaintRow(baseRow);
    expect(mapped.solvedBy).toBeNull();
    expect(mapped.activeClaim).toBeNull();
  });
});

describe("loadHelperSummaries", () => {
  it("returns only name, type, slug and the new mark - no id, phone, e-mail or token", async () => {
    const map = await loadHelperSummaries(fake.asClient(), [H1]);
    const summary = map.get(H1);
    expect(summary).toEqual({ slug: "green-karachi", nameEn: "Green Karachi", nameUr: "گرین کراچی", helperType: "ngo", isNew: true });
    const json = JSON.stringify([...map.values()]);
    for (const secret of ["phone", "email", "0300", "token", TOKEN_HASH, H1]) expect(json).not.toContain(secret);
  });

  it("leaves out unverified helpers, and switched-off ones when activeOnly", async () => {
    expect((await loadHelperSummaries(fake.asClient(), [H_UNVERIFIED])).size).toBe(0);
    expect((await loadHelperSummaries(fake.asClient(), [H_OFF])).size).toBe(1);
    expect((await loadHelperSummaries(fake.asClient(), [H_OFF], { activeOnly: true })).size).toBe(0);
  });

  it("the 'new' mark goes away after 3 settled fixes", async () => {
    const settled = (status: string) => ({ complaint_id: C_DONE, helper_id: H1, status });
    fake.seed("helper_claims", [settled("completed"), settled("rejected"), settled("active"), settled("expired")]);
    expect((await loadHelperSummaries(fake.asClient(), [H1])).get(H1)?.isNew).toBe(true); // 2 settled
    fake.seed("helper_claims", [settled("completed")]);
    expect((await loadHelperSummaries(fake.asClient(), [H1])).get(H1)?.isNew).toBe(false); // 3 settled
  });
});

describe("loadComplaintHelperInfo", () => {
  it("a sensitive complaint gets null/null and nothing is even looked up", async () => {
    fake.seed("helper_claims", [{ complaint_id: C_SENSITIVE, helper_id: H1, status: "active", expires_at: FUTURE }]);
    const info = await loadComplaintHelperInfo(fake.asClient(), { id: C_SENSITIVE, status: "resolved_community", is_sensitive: true, solved_by_helper_id: H1 });
    expect(info).toEqual({ solvedBy: null, activeClaim: null });
  });

  it("a switched-off helper keeps the credit but gets no banner; an expired claim shows no banner", async () => {
    const credit = await loadComplaintHelperInfo(fake.asClient(), { id: C_DONE, status: "resolved_community", is_sensitive: false, solved_by_helper_id: H_OFF });
    expect(credit.solvedBy?.slug).toBe("switched-off");

    fake.seed("helper_claims", [{ complaint_id: C_OPEN, helper_id: H_OFF, status: "active", expires_at: FUTURE }]);
    expect((await loadComplaintHelperInfo(fake.asClient(), { id: C_OPEN, status: "published", is_sensitive: false })).activeClaim).toBeNull();

    fake.tables.helper_claims = [{ complaint_id: C_OPEN, helper_id: H1, status: "active", expires_at: PAST }];
    expect((await loadComplaintHelperInfo(fake.asClient(), { id: C_OPEN, status: "published", is_sensitive: false })).activeClaim).toBeNull();
  });

  it("a database problem never throws: the page just shows no helper", async () => {
    fake.failNext("helper_claims", "select", "db down");
    const info = await loadComplaintHelperInfo(fake.asClient(), { id: C_OPEN, status: "published", is_sensitive: false });
    expect(info).toEqual({ solvedBy: null, activeClaim: null });
  });
});

describe("getComplaintById (detail page data)", () => {
  it("shows the credit on a community-confirmed complaint, without any secret field", async () => {
    const complaint = await getComplaintById(C_DONE);
    expect(complaint?.solvedBy?.slug).toBe("green-karachi");
    const json = JSON.stringify(complaint);
    for (const secret of ["token", TOKEN_HASH, "0300", "x@example.org", "phone", "email"]) expect(json).not.toContain(secret);
  });

  it("shows the banner on an open complaint with a running claim", async () => {
    fake.seed("helper_claims", [{ complaint_id: C_OPEN, helper_id: H1, status: "active", expires_at: FUTURE }]);
    const complaint = await getComplaintById(C_OPEN);
    expect(complaint?.activeClaim?.helper.slug).toBe("green-karachi");
    expect(complaint?.solvedBy).toBeNull();
  });

  it("a department-resolved complaint has no helper credit", async () => {
    expect((await getComplaintById(C_DEPT))?.solvedBy).toBeNull();
  });

  it("a sensitive complaint has no credit and no banner", async () => {
    fake.seed("helper_claims", [{ complaint_id: C_SENSITIVE, helper_id: H1, status: "active", expires_at: FUTURE }]);
    const complaint = await getComplaintById(C_SENSITIVE);
    expect(complaint?.solvedBy).toBeNull();
    expect(complaint?.activeClaim).toBeNull();
  });
});

describe("getHelperProfileResult", () => {
  it("lists the helper's confirmed fixes, never a sensitive one, and no ids or secrets of the helper", async () => {
    const { data, unavailable } = await getHelperProfileResult("green-karachi");
    expect(unavailable).toBe(false);
    expect(data?.helper.slug).toBe("green-karachi");
    expect(data?.solved.map((c) => c.id)).toEqual([C_DONE]);
    const json = JSON.stringify(data);
    for (const secret of ["token", TOKEN_HASH, "0300", "x@example.org", "phone", "email", H1]) expect(json).not.toContain(secret);
  });

  it("unknown, unverified and switched-off helpers are simply not found", async () => {
    for (const slug of ["nobody", "not-yet", "switched-off", "../etc/passwd", "UPPER"]) {
      const result = await getHelperProfileResult(slug);
      expect(result.data, slug).toBeNull();
      expect(result.unavailable, slug).toBe(false);
    }
  });

  it("a database failure is reported as unavailable, not as 'not found'", async () => {
    fake.failNext("helper_profiles", "select", "db down");
    const result = await getHelperProfileResult("green-karachi");
    expect(result.data).toBeNull();
    expect(result.unavailable).toBe(true);
  });
});

describe("wiring", () => {
  it("success stories read the helper name only through the shared public loader", () => {
    const data = read("src/app/_lib/data.ts");
    expect(data).toContain("loadHelperSummaries");
    expect(data).toContain('row.status === "resolved_community"');
    expect(data).not.toContain("token_hash");
  });

  it("the complaint API and the pages use the same helper loader (no second copy of the rules)", () => {
    expect(read("src/app/api/complaints/[id]/route.ts")).toContain("loadComplaintHelperInfo");
    expect(read("src/app/_lib/data.ts")).toContain("loadComplaintHelperInfo");
  });

  it("the sitemap lists /helpers, and /app is still there", () => {
    const sitemap = read("src/app/sitemap.ts");
    expect(sitemap).toContain('"/helpers"');
    expect(sitemap).toContain('"/app"');
  });
});
