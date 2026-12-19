import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { GET } from "@/app/api/complaints/nearby/route";
import { mapNearbyRow, NEARBY_DAYS, NEARBY_MAX, NEARBY_RADIUS_M } from "@/lib/nearby";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const ID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let fake: FakeSupabase;
let nextIp = 10;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function row(over: Record<string, unknown> = {}) {
  return {
    id: ID_A,
    description: "Open gutter next to the school gate",
    area_name: "Gulshan-e-Iqbal",
    town_name: "Gulshan Town",
    photo_url: "https://fake.supabase.co/storage/v1/object/public/complaint-media/reports/a.jpg",
    status: "published",
    affected_count: 4,
    created_at: "2026-09-20T10:00:00.000Z",
    distance_m: 47,
    ...over,
  };
}

async function lookup(query: Record<string, string>, ip?: string) {
  const url = new URL("http://localhost/api/complaints/nearby");
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const response = await GET(new NextRequest(url, { headers: { "x-forwarded-for": ip ?? `203.0.113.${nextIp++}` } }));
  return { response, json: (await response.json()) as Record<string, unknown> };
}

const OK_QUERY = { category: "gutter_sewerage", lat: "24.9200", lng: "67.0900" };

describe("GET /api/complaints/nearby - input checks", () => {
  it("rejects a bad category, a missing or invalid pin and a pin outside Karachi", async () => {
    expect((await lookup({ ...OK_QUERY, category: "nope" })).json).toMatchObject({ ok: false, code: "INVALID_CATEGORY" });
    expect((await lookup({ category: "garbage", lng: "67.09" })).json).toMatchObject({ ok: false, code: "INVALID_LOCATION" });
    expect((await lookup({ ...OK_QUERY, lat: "abc" })).response.status).toBe(400);
    expect((await lookup({ ...OK_QUERY, lat: "30.0" })).response.status).toBe(400);
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("never looks anything up for the sensitive category", async () => {
    fake.rpcResults.find_nearby_complaints = [row()];
    const { response, json } = await lookup({ ...OK_QUERY, category: "sensitive_activity" });
    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true, complaints: [] });
    expect(fake.rpcCalls).toHaveLength(0);
  });
});

describe("GET /api/complaints/nearby - results", () => {
  it("asks the database with the shared radius / age / limit and returns public fields only", async () => {
    fake.rpcResults.find_nearby_complaints = [row({ distance_m: 47, description: undefined })];
    const { response, json } = await lookup(OK_QUERY);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fake.rpcCalls).toEqual([
      {
        name: "find_nearby_complaints",
        args: {
          p_category: "gutter_sewerage",
          p_lat: 24.92,
          p_lng: 67.09,
          p_radius_m: NEARBY_RADIUS_M,
          p_days: NEARBY_DAYS,
          p_limit: NEARBY_MAX,
        },
      },
    ]);
    const [first] = json.complaints as Record<string, unknown>[];
    expect(first).toMatchObject({ id: ID_A, status: "published", affectedCount: 4, distanceM: 50 });
    // No coordinates, no tracking data, nothing that is not public.
    expect(Object.keys(first).sort()).toEqual(
      ["affectedCount", "areaName", "createdAt", "distanceM", "id", "photoUrl", "snippet", "status", "townName"].sort()
    );
  });

  it("drops sensitive rows, hides private media and caps the list", async () => {
    fake.rpcResults.find_nearby_complaints = [
      row({ id: ID_B, is_sensitive: true }),
      row({ photo_url: "private:reports/x.jpg" }),
      row({ id: "c1" }),
      row({ id: "c2" }),
      row({ id: "c3" }),
    ];
    const { json } = await lookup(OK_QUERY);
    const list = json.complaints as { id: string; photoUrl: string | null }[];
    expect(list).toHaveLength(NEARBY_MAX);
    expect(list.map((c) => c.id)).not.toContain(ID_B);
    expect(list[0].photoUrl).toBeNull();
  });

  it("answers an empty list (not an error) when the lookup fails, so reporting is never blocked", async () => {
    // fake.rpc never fails, so make the rpc return an error shape instead.
    fake.rpc = () => Promise.resolve({ data: null, error: { message: "function does not exist" } });
    const { response, json } = await lookup(OK_QUERY);
    expect(response.status).toBe(200);
    expect(json).toEqual({ ok: true, complaints: [] });
  });

  it("limits lookups per IP", async () => {
    fake.rpcResults.find_nearby_complaints = [];
    const ip = "198.51.100.7";
    for (let i = 0; i < 60; i++) expect((await lookup(OK_QUERY, ip)).response.status).toBe(200);
    const blocked = await lookup(OK_QUERY, ip);
    expect(blocked.response.status).toBe(429);
    expect(blocked.json.code).toBe("RATE_LIMITED");
  });
});

describe("mapNearbyRow", () => {
  it("shortens long descriptions and rejects broken rows", () => {
    const long = mapNearbyRow({ ...row(), description: `${"word ".repeat(60)}end` });
    expect(long?.snippet.length).toBeLessThanOrEqual(120);
    expect(long?.snippet.endsWith("\u2026")).toBe(true);
    expect(mapNearbyRow({ status: "published" })).toBeNull();
    expect(mapNearbyRow({ id: ID_A })).toBeNull();
  });
});

describe("migration 0011", () => {
  const sql = read("supabase/migrations/0011_duplicate_detection.sql");
  const finder = sql.slice(sql.indexOf("function public.find_nearby_complaints"), sql.indexOf("-- Helps the box filter"));

  it("only matches same-category, public, open, recent, non-merged complaints", () => {
    expect(finder).toContain("c.category = p_category");
    expect(finder).toContain("c.is_sensitive = false");
    expect(finder).toContain("c.is_duplicate_of is null");
    expect(finder).toContain("'published', 'in_progress', 'citizen_fix_pending_verification', 'reopened'");
    expect(finder).not.toContain("pending_review");
    expect(finder).toContain("p.days");
  });

  it("is server-only", () => {
    expect(sql).toMatch(/revoke all on function public\.find_nearby_complaints\([^)]*\) from public/);
    expect(sql).toMatch(/grant execute on function public\.find_nearby_complaints\([^)]*\) to service_role/);
    expect(sql).not.toMatch(/grant execute[^;]*to (anon|authenticated)/);
  });

  it("makes the ranking ignore merged duplicates", () => {
    const ranking = sql.slice(sql.indexOf("function public.authority_ranking_stats"));
    expect(ranking).toContain("and c.is_duplicate_of is null");
    expect(ranking).toContain("c.status not in ('rejected', 'pending_review')");
  });
});

describe("report form wiring", () => {
  const form = read("src/components/report/ReportForm.tsx");
  const prompt = read("src/components/report/NearbyComplaints.tsx");

  it("asks for suggestions after the location step, but never for sensitive reports", () => {
    expect(form).toContain("/api/complaints/nearby");
    expect(form).toContain("NEARBY_EXCLUDED_CATEGORIES.includes(category)");
    expect(form).toContain("<NearbyComplaints");
  });

  it("lets the citizen join an existing report with the normal 'affected' vote", () => {
    expect(prompt).toContain('"/api/affected"');
    expect(prompt).toContain('vote: "affected"');
  });

  it.each([
    ["en", en],
    ["ur", ur],
  ])("%s has all the nearby texts", (_name, messages) => {
    const report = messages.report as Record<string, string>;
    for (const key of [
      "nearbyChecking",
      "nearbyTitle",
      "nearbyIntro",
      "nearbyDistance",
      "nearbyJoin",
      "nearbyViewReport",
      "nearbyDifferent",
      "nearbyDifferentHint",
      "nearbyJoinedTitle",
      "nearbyJoinedNote",
    ]) {
      expect(report[key], `report.${key}`).toBeTruthy();
    }
    expect(report.nearbyDistance).toContain("{meters}");
  });
});
