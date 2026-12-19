import { NextResponse } from "next/server";

/**
 * Cross-site write guard for the PUBLIC write routes (vote, report, contact, upload, track, helper / officer calls).
 *
 * Those routes use no login cookie, but the vote route remembers a voter cookie, and a page on another website could
 * make a visitor's browser send a POST to us. Browsers always say who started a request (Sec-Fetch-Site, Origin), so a
 * request that clearly comes from ANOTHER site is refused with 403.
 *
 * It is deliberately lenient: a request with neither header (curl, a server, an old browser, the tests) is NOT refused,
 * because these routes are protected by rate limits and Turnstile anyway; this only closes the browser CSRF hole.
 * The admin routes keep their own, stricter check (isSameOrigin in admin-auth.ts).
 */
export function blockCrossSiteWrite(request: Request): NextResponse | null {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return refuse();

  const origin = request.headers.get("origin");
  if (origin) {
    const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host")].filter((h): h is string => !!h);
    try {
      const originHost = new URL(origin).host;
      // "null" origins (sandboxed iframes, file://) cannot parse and are refused too.
      if (hosts.length > 0 && !hosts.includes(originHost)) return refuse();
    } catch {
      return refuse();
    }
  }
  return null;
}

function refuse() {
  return NextResponse.json(
    { ok: false, error: "Request not allowed.", code: "FORBIDDEN_ORIGIN" },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}
