import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/components/layout/locale";

/**
 * First guard on every page request. Next.js 16 calls
 * this file "proxy" (it was "middleware" before). It makes sure the
 * URL always starts with a language, /en/... or /ur/... . A request for
 * "/report" is redirected to "/en/report" (or "/ur/report" for Urdu visitors).
 * API routes, Next.js internals and static files are never touched.
 */

const LOCALE_COOKIE = "NEXT_LOCALE";
const ONE_YEAR = 60 * 60 * 24 * 365;
const isProd = process.env.NODE_ENV === "production";

function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}

/** Picks the language: saved cookie first, then the browser's Accept-Language, else English. */
function detectLocale(request: NextRequest): Locale {
  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(saved)) return saved;

  const header = request.headers.get("accept-language") ?? "";
  for (const part of header.split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const firstSegment = pathname.split("/").filter(Boolean)[0];

  // Already has a language in the URL: just remember it for next time.
  if (isLocale(firstSegment)) {
    const response = NextResponse.next();
    if (request.cookies.get(LOCALE_COOKIE)?.value !== firstSegment) {
      response.cookies.set(LOCALE_COOKIE, firstSegment, { path: "/", maxAge: ONE_YEAR, sameSite: "lax", secure: isProd });
    }
    return response;
  }

  // No language yet: redirect "/report" -> "/en/report", keeping the query string.
  const url = request.nextUrl.clone();
  url.pathname = `/${detectLocale(request)}${pathname === "/" ? "" : pathname}`;
  // The target depends on the saved language and the browser language, so no cache may reuse this answer for another visitor.
  const redirect = NextResponse.redirect(url);
  redirect.headers.set("Vary", "Accept-Language, Cookie");
  redirect.headers.set("Cache-Control", "no-store");
  return redirect;
}

export const config = {
  // Skip /api, /_next, and any path with a file extension (favicon.ico, images, fonts, manifest...).
  // "api" and "_next" must be a whole first segment, so a page path that merely STARTS with those letters
  // (for example "/apiary") is still given a language.
  matcher: ["/((?!api/|api$|_next/|_next$|.*\\..*).*)"],
};
