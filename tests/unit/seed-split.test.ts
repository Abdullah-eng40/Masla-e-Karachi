import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("seed files are split (masla 5)", () => {
  it("seed.sql (production safe) has no demo data", () => {
    const sql = read("supabase/seed.sql");
    expect(sql).toContain("insert into public.authorities");
    expect(sql).toContain("insert into public.authority_routes");
    expect(sql).not.toContain("insert into public.complaints");
    expect(sql).not.toContain("insert into public.complaint_votes");
    expect(sql).not.toContain("insert into public.status_updates");
    expect(sql).not.toContain("'seed-");
  });

  it("seed-demo.sql carries the DEMO ONLY banner and a clean-up statement", () => {
    const sql = read("supabase/seed-demo.sql");
    expect(sql.slice(0, 600)).toContain("DEMO ONLY - NEVER RUN ON PRODUCTION");
    expect(sql).toContain("insert into public.complaints");
    expect(sql).toContain("delete from public.complaints where tracking_code_hash like 'seed-%'");
  });
});
