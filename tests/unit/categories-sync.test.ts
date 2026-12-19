import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { CATEGORIES } from "@/components/report/CategoryStep";
import { SERVER_CATEGORIES } from "@/app/_lib/categories";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const EXPECTED = [
  "gutter_sewerage",
  "road_pothole",
  "garbage",
  "water_supply",
  "electricity",
  "gas",
  "street_light",
  "sensitive_activity",
];

describe("category ids stay in sync", () => {
  it("form list, server list and both message files have the same ids", () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual(EXPECTED);
    expect(SERVER_CATEGORIES.map((c) => c.id)).toEqual(EXPECTED);
    expect(Object.keys(en.categories)).toEqual(EXPECTED);
    expect(Object.keys(ur.categories)).toEqual(EXPECTED);
  });

  it("the API route accepts exactly these ids", () => {
    const src = read("src/app/api/complaints/route.ts");
    const block = src.slice(src.indexOf("const VALID_CATEGORIES"), src.indexOf("] as const"));
    const ids = [...block.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(EXPECTED);
  });

  it("migration 0008 allows the same ids and converts the old one", () => {
    const sql = read("supabase/migrations/0008_split_categories.sql");
    const check = sql.slice(sql.indexOf("add constraint complaints_category_check"));
    const ids = [...check.slice(0, check.indexOf(");")).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(ids).toEqual(EXPECTED);
    expect(sql).toContain("where category = 'electricity_gas_light'");
  });

  it("seed gives gas to SSGC and electricity + street light to K-Electric", () => {
    const seed = read("supabase/seed.sql");
    expect(seed).toMatch(/'k-electric'.*array\['electricity', 'street_light'\]/);
    expect(seed).toMatch(/'ssgc'.*array\['gas'\]/);
    expect(seed).not.toMatch(/array\['electricity_gas_light'\]/);
  });
});
