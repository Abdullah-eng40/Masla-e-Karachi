import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(join(process.cwd(), "supabase/migrations/0007_published_at_trigger.sql"), "utf8");
// Ignore comment lines so the checks only look at real SQL.
const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");

describe("migration 0007 (published_at trigger)", () => {
  it("sets published_at = now() only when status becomes 'published' and it is still empty", () => {
    expect(code).toContain("new.status = 'published'");
    expect(code).toContain("new.status is distinct from old.status");
    expect(code).toContain("new.published_at is null");
    expect(code).toContain("new.published_at = now()");
  });

  it("runs before an update of status, per row", () => {
    expect(code).toMatch(/create trigger complaints_set_published_at\s+before update of status on public\.complaints\s+for each row/);
  });

  it("is safe to run again", () => {
    expect(code).toContain("create or replace function public.set_published_at()");
    expect(code).toContain("drop trigger if exists complaints_set_published_at on public.complaints");
  });

  it("does not change any data by itself (the backfill stays commented out)", () => {
    expect(code).not.toMatch(/update public\.complaints set/i);
  });

  it("the admin approve route sets published_at too", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/admin/complaints/[id]/moderate/route.ts"), "utf8");
    expect(route).toContain("published_at: now");
  });
});
