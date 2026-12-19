import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("masla 21: /official page", () => {
  const page = read("src/app/[locale]/official/page.tsx");

  it("renders OfficialDashboard, not ComingSoon", () => {
    expect(page).toContain("<OfficialDashboard");
    expect(page).toContain('from "./OfficialDashboard"');
    expect(page).not.toContain("ComingSoon");
  });

  it("is hidden from search engines", () => {
    expect(page).toContain("index: false");
  });

  it("the dashboard asks for the interim token and calls /api/official/complaints", () => {
    const dashboard = read("src/app/[locale]/official/OfficialDashboard.tsx");
    expect(dashboard).toContain("/api/official/complaints");
    expect(dashboard).toContain("x-official-token");
  });
});
