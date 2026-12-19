import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { blockCrossSiteWrite } from "@/lib/csrf";

const req = (headers: Record<string, string>) => new Request("https://masla.example/api/affected", { method: "POST", headers });

describe("cross-site write guard", () => {
  it("lets same-origin browser requests through", () => {
    expect(blockCrossSiteWrite(req({ host: "masla.example", origin: "https://masla.example", "sec-fetch-site": "same-origin" }))).toBeNull();
  });
  it("lets header-less clients through (curl, servers, tests)", () => {
    expect(blockCrossSiteWrite(req({}))).toBeNull();
  });
  it("refuses a request that the browser marks cross-site", () => {
    expect(blockCrossSiteWrite(req({ "sec-fetch-site": "cross-site" }))?.status).toBe(403);
  });
  it("refuses a foreign Origin and the null origin", () => {
    expect(blockCrossSiteWrite(req({ host: "masla.example", origin: "https://evil.example" }))?.status).toBe(403);
    expect(blockCrossSiteWrite(req({ host: "masla.example", origin: "null" }))?.status).toBe(403);
  });
  it("is wired into every public write route", () => {
    for (const r of ["affected", "complaints", "contact", "upload", "track", "my-complaints", "official/complaints", "helper/claims", "complaints/[id]", "helper/claims/[id]/withdraw"]) {
      expect(readFileSync(`src/app/api/${r}/route.ts`, "utf8")).toContain("blockCrossSiteWrite(request)");
    }
  });
});
