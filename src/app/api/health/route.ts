import { NextResponse } from "next/server";
import { QUERY_TIMEOUT_MS } from "@/app/_lib/data";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
// Never cached: an uptime monitor must see the state right now.
export const dynamic = "force-dynamic";

/**
 * GET /api/health - for an uptime monitor (call it every 5 minutes).
 *
 * - Public on purpose and tiny: no secrets, no version numbers, no variable names, no error text.
 * - HTTP 200 means "the website itself is answering". The database is reported in the body:
 *     { "ok": true, "time": "...", "database": "ok" | "unavailable" }
 *   Point the monitor at this URL and make it look for the text "database":"ok", so a dead
 *   database raises an alert even though the website is still up.
 * - It always answers fast: the database check gets a short budget (never longer than the shared
 *   page-data timeout of src/app/_lib/data.ts) and is NOT retried. A slow database is reported as
 *   "unavailable"; it never makes this route hang.
 * - One very small read (1 row, 1 column). The answer is remembered for a few seconds per server
 *   instance, so a flood of calls cannot turn into a flood of database queries.
 */

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

// Budget for the one database check. Shorter than a page query on purpose: a monitor needs a quick answer.
const HEALTH_DB_TIMEOUT_MS = Math.min(QUERY_TIMEOUT_MS, 3000);
// How long one database answer is reused (per server instance).
const HEALTH_CACHE_MS = 10_000;

type DatabaseState = "ok" | "unavailable";

let cached: { state: DatabaseState; at: number } | null = null;
let inFlight: Promise<DatabaseState> | null = null;

async function checkDatabase(): Promise<DatabaseState> {
  try {
    const supabase = getSupabaseAdmin();
    const signal = AbortSignal.timeout(HEALTH_DB_TIMEOUT_MS);
    const query = supabase.from("complaints").select("id").limit(1).abortSignal(signal);
    // The race is a second safety net: whatever happens, this function returns in time.
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("health check timed out")), HEALTH_DB_TIMEOUT_MS + 250).unref?.();
    });
    const { error } = await Promise.race([query, timeout]);
    return error ? "unavailable" : "ok";
  } catch {
    // Not configured, timeout, network error: all are just "unavailable". The reason is never sent out.
    return "unavailable";
  }
}

async function getDatabaseState(): Promise<DatabaseState> {
  const now = Date.now();
  if (cached && now - cached.at < HEALTH_CACHE_MS) return cached.state;
  // Calls that arrive while a check is running share it instead of starting more.
  if (!inFlight) {
    inFlight = checkDatabase()
      .then((state) => {
        cached = { state, at: Date.now() };
        return state;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export async function GET() {
  const database = await getDatabaseState();
  return NextResponse.json({ ok: true, time: new Date().toISOString(), database }, { headers: NO_STORE });
}

// A health check is read-only. Anything else is refused.
export function POST() {
  return new NextResponse(null, { status: 405, headers: { ...NO_STORE, Allow: "GET" } });
}
