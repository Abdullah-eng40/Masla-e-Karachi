import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeTown, pickAuthorityId, type AuthorityRow, type RouteRow } from "@/lib/authority-routing";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const authorities: AuthorityRow[] = [
  { id: "kmc-id", slug: "kmc", categories: ["road_pothole"] },
  { id: "ke-id", slug: "k-electric", categories: ["electricity", "street_light"] },
  { id: "ssgc-id", slug: "ssgc", categories: ["gas"] },
];

describe("normalizeTown", () => {
  it.each([
    ["Gulshan-e-Iqbal Town", "gulshan e iqbal"],
    ["  Korangi   Town ", "korangi"],
    ["Saddar", "saddar"],
    ["Town", "town"],
    ["", null],
    ["---", null],
  ])("%j -> %j", (input, expected) => {
    expect(normalizeTown(input)).toBe(expected);
  });
  it("gives null for a non-string", () => {
    expect(normalizeTown(undefined)).toBeNull();
    expect(normalizeTown(null)).toBeNull();
  });
});

describe("pickAuthorityId", () => {
  const routes: RouteRow[] = [
    { authority_id: "kmc-id", category: "garbage", town_key: null, priority: 100 },
    { authority_id: "other-b", category: "garbage", town_key: "korangi", priority: 20 },
    { authority_id: "other-a", category: "garbage", town_key: "korangi", priority: 10 },
    { authority_id: "late-id", category: "garbage", town_key: null, priority: 200 },
  ];

  it("prefers a route for the complaint's town", () => {
    expect(pickAuthorityId("garbage", "Korangi Town", routes, authorities)).toBe("other-a");
  });

  it("uses the default route of the category when the town has no route", () => {
    expect(pickAuthorityId("garbage", "Malir Town", routes, authorities)).toBe("kmc-id");
    expect(pickAuthorityId("garbage", "Karachi", routes, authorities)).toBe("kmc-id");
  });

  it("lowest priority wins, whatever order the rows come in", () => {
    const shuffled = [...routes].reverse();
    expect(pickAuthorityId("garbage", "Malir", shuffled, authorities)).toBe("kmc-id");
    expect(pickAuthorityId("garbage", "Korangi", shuffled, authorities)).toBe("other-a");
  });

  it("breaks a priority tie by authority id", () => {
    const tie: RouteRow[] = [
      { authority_id: "b", category: "gas", town_key: null, priority: 100 },
      { authority_id: "a", category: "gas", town_key: null, priority: 100 },
    ];
    expect(pickAuthorityId("gas", "x", tie, [])).toBe("a");
    expect(pickAuthorityId("gas", "x", [...tie].reverse(), [])).toBe("a");
  });

  it("falls back to the authorities' category list, smallest slug first", () => {
    const two: AuthorityRow[] = [
      { id: "z-id", slug: "zeta", categories: ["gas"] },
      { id: "a-id", slug: "alpha", categories: ["gas"] },
    ];
    expect(pickAuthorityId("gas", "Saddar", [], two)).toBe("a-id");
    expect(pickAuthorityId("gas", "Saddar", [], [...two].reverse())).toBe("a-id");
  });

  it("returns null when nothing matches", () => {
    expect(pickAuthorityId("garbage", "Saddar", [], authorities)).toBeNull();
  });

  it("a route for another category is ignored", () => {
    expect(pickAuthorityId("gas", "Korangi", routes, authorities)).toBe("ssgc-id");
  });
});

describe("migration 0009 and seed", () => {
  it("0009 creates authority_routes with a unique key and RLS", () => {
    const sql = read("supabase/migrations/0009_authority_routes.sql");
    expect(sql).toContain("create table if not exists public.authority_routes");
    expect(sql).toContain("authority_routes_unique_idx");
    expect(sql).toContain("enable row level security");
  });

  it("0009 lists the same categories as migration 0008", () => {
    const ids = (sql: string) => [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    const m9 = read("supabase/migrations/0009_authority_routes.sql");
    const block = m9.slice(m9.indexOf("category in ("), m9.indexOf(");", m9.indexOf("category in (")));
    const m8 = read("supabase/migrations/0008_split_categories.sql");
    const block8 = m8.slice(m8.indexOf("category in ("), m8.indexOf(");", m8.indexOf("category in (")));
    expect(ids(block)).toEqual(ids(block8));
  });

  it("seed Part A fills the default routes", () => {
    expect(read("supabase/seed.sql")).toContain("insert into public.authority_routes");
  });
});
