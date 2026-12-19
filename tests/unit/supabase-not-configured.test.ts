import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mode: "missing" as "missing" | "crash" }));

vi.mock("@/lib/supabase/server", async () => {
  const errors = await vi.importActual<typeof import("@/lib/supabase/errors")>("@/lib/supabase/errors");
  return {
    getSupabaseAdmin: () => {
      if (state.mode === "missing") throw new errors.SupabaseNotConfiguredError();
      throw new Error("something else broke");
    },
    MEDIA_BUCKET: "complaint-media",
    PRIVATE_MEDIA_BUCKET: "complaint-media-private",
  };
});

import { GET as session } from "@/app/api/admin/session/route";
import { GET as rankings } from "@/app/api/rankings/route";
import { isSupabaseNotConfigured, SupabaseNotConfiguredError } from "@/lib/supabase/errors";

const req = (path: string) => new NextRequest(`http://localhost${path}`);

afterEach(() => {
  state.mode = "missing";
  vi.restoreAllMocks();
});

describe("Supabase env keys missing -> clear 503, not 500", () => {
  it("/api/rankings answers 503 service_unavailable", async () => {
    const res = await rankings(req("/api/rankings"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false, error: "service_unavailable", code: "NOT_CONFIGURED" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("/api/admin/session answers 503 service_unavailable", async () => {
    const res = await session(req("/api/admin/session"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false, error: "service_unavailable", code: "NOT_CONFIGURED" });
  });

  it("real unexpected errors stay 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.mode = "crash";
    expect((await rankings(req("/api/rankings"))).status).toBe(500);
    expect((await session(req("/api/admin/session"))).status).toBe(500);
  });

  it("error helper recognises the missing-keys error only", () => {
    expect(isSupabaseNotConfigured(new SupabaseNotConfiguredError())).toBe(true);
    expect(isSupabaseNotConfigured(new Error("Supabase is not configured. x"))).toBe(true);
    expect(isSupabaseNotConfigured(new Error("network down"))).toBe(false);
    expect(isSupabaseNotConfigured("text")).toBe(false);
  });

  it("the 503 code has a friendly text in both languages", async () => {
    const en = (await import("@/messages/en.json")).default as { admin?: unknown };
    const ur = (await import("@/messages/ur.json")).default as { admin?: unknown };
    expect(JSON.stringify(en)).toContain('"NOT_CONFIGURED"');
    expect(JSON.stringify(ur)).toContain('"NOT_CONFIGURED"');
  });
});
