import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("masla 26: Leaflet comes from npm, not from a CDN", () => {
  const map = read("src/app/[locale]/map/ComplaintsMap.tsx");

  it("ComplaintsMap uses the npm package and its css", () => {
    expect(map).toContain('import("leaflet")');
    expect(map).toContain('import "leaflet/dist/leaflet.css"');
  });

  it("ComplaintsMap does not load scripts or styles from the internet", () => {
    expect(map).not.toContain("unpkg");
    expect(map).not.toContain("createElement(\"script\")");
    expect(map).not.toContain("window.L");
  });

  it("the CSP no longer mentions unpkg.com", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.flatMap((r) => r.headers);
    const csp = all.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).not.toContain("unpkg");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("https://tile.openstreetmap.org"); // map tiles must still load
  });

  it("no other source file points at unpkg", () => {
    expect(read("next.config.ts")).not.toContain("https://unpkg.com");
  });
});
