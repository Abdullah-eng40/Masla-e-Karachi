import { NextRequest, NextResponse } from "next/server";
import { blockCrossSiteWrite } from "@/lib/csrf";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getClientIp, hashIp, hashTrackingCode, isValidTrackingCode } from "@/lib/tracking-code";
import { checkRateLimitCost } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Must match MAX_LOOKUP in my-complaints/MyComplaintsList.tsx.
const MAX_CODES = 30;

// Tracking-code guessing limit: 400 code LOOKUPS per hour per IP hash. Every unique valid code in a request costs
// one lookup (a request with 30 codes costs 30), so this route is not easier to use for guessing than /api/track
// (20 guesses per hour). A tracking code is the only proof of ownership of a report.
// A normal browser sends only the codes it still needs (a few active codes every 3 minutes), far below 400.
// On shared mobile-carrier IPs many people share this allowance; the notification watcher backs off on a 429
// instead of retrying, and "Check now" shows a message.
const LOOKUPS_PER_HOUR = 400;

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, error, code }, { status });
}

interface AuthorityRow {
  name_en: string;
  name_ur: string;
  short_name: string;
}

/**
 * POST /api/my-complaints - status of several saved tracking codes at once (My Complaints page and the
 * notification check). Body: { codes: string[] } (max 30). The browser keeps the codes; the server only
 * ever sees the codes it is asked about and compares hashes. Unknown codes come back as complaint: null.
 * Response: { results: [{ code, complaint: { id, category, status, areaName, townName, authority,
 * createdAt, updatedAt } | null }] }
 */
export async function POST(request: NextRequest) {
  try {
    const crossSite = blockCrossSiteWrite(request);
    if (crossSite) return crossSite;
    const body = (await request.json().catch(() => null)) as { codes?: unknown } | null;
    if (!body || !Array.isArray(body.codes) || body.codes.length === 0 || body.codes.length > MAX_CODES) {
      return fail(400, "INVALID_REQUEST", "Send between 1 and 30 tracking codes.");
    }
    const codes: string[] = [];
    for (const raw of body.codes) {
      const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
      if (!isValidTrackingCode(code)) return fail(400, "INVALID_CODE", "Invalid tracking code format.");
      if (!codes.includes(code)) codes.push(code);
    }

    const supabase = getSupabaseAdmin();
    // Only valid requests are counted, one unit per unique valid code. Fails closed: a broken limiter never
    // switches protection off.
    const limit = await checkRateLimitCost(supabase, {
      key: `my-complaints:${hashIp(getClientIp(request.headers))}`,
      limit: LOOKUPS_PER_HOUR,
      windowMs: 60 * 60 * 1000,
      cost: codes.length,
    });
    if (!limit.allowed) return fail(limit.unavailable ? 503 : 429, "RATE_LIMITED", "Too many attempts. Try again later.");

    const hashes = codes.map((code) => hashTrackingCode(code));
    const { data, error } = await supabase
      .from("complaints")
      .select(
        `id, category, status, area_name, town_name, is_sensitive, created_at, updated_at, tracking_code_hash,
         authority:authorities(name_en, name_ur, short_name)`
      )
      .in("tracking_code_hash", hashes);
    if (error) throw error;

    const byHash = new Map((data ?? []).map((row) => [row.tracking_code_hash as string, row]));
    const results = codes.map((code) => {
      const row = byHash.get(hashTrackingCode(code));
      if (!row) return { code, complaint: null };
      const authority = (Array.isArray(row.authority) ? row.authority[0] : row.authority) as AuthorityRow | null;
      return {
        code,
        complaint: {
          id: row.id,
          category: row.category,
          status: row.status,
          areaName: row.is_sensitive ? "Location withheld" : row.area_name,
          townName: row.town_name,
          authority: authority ?? null,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
      };
    });

    return NextResponse.json({ results });
  } catch (err) {
    console.error("POST /api/my-complaints failed:", err instanceof Error ? err.message : err);
    return fail(500, "SERVER_ERROR", "Could not load the status.");
  }
}
