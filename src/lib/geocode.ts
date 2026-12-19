/**
 * Reverse geocoding (pin -> area / town name) through OpenStreetMap Nominatim.
 * Nominatim policy: identify the app with a User-Agent and stay well below 1 request per second.
 * Here: 4 second timeout, a small in-memory cache (coordinates rounded to ~100 m), one shared request for
 * identical lookups that are in flight at the same time, a short pause after a failure, and a graceful
 * fallback (null) - a report is never blocked because the name lookup failed.
 * At larger scale replace this with a self-hosted or paid geocoder.
 *
 * Safety (SEC-4):
 *  - Fixed host: the URL is a constant; only numbers are put into the query string, so a caller can never
 *    steer this request to another host (no SSRF). Redirects are refused.
 *  - Privacy: only coordinates rounded to ~100 m leave the server, never the exact pin.
 *  - The answer is read with a size limit and checked for its shape before anything is used.
 */
export interface Place {
  area: string;
  town: string;
}

const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const TIMEOUT_MS = 4000;
const MAX_BODY_BYTES = 32 * 1024; // a real answer is about 1-2 KB
const CACHE_MAX = 500;
const FAILURE_PAUSE_MS = 60_000; // after a failed lookup of a place, do not ask for the same place again for a minute
const cache = new Map<string, Place | null>();
const failedUntil = new Map<string, number>();
const inFlight = new Map<string, Promise<Place | null>>();

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
  return text.length > 0 ? text : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a JSON answer of at most MAX_BODY_BYTES. Anything bigger, empty or not JSON gives null. */
async function readSmallJson(res: Response): Promise<unknown> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;

  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

async function lookup(roundedLat: number, roundedLng: number): Promise<Place | null> {
  try {
    const url = new URL(NOMINATIM_REVERSE_URL);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("zoom", "16");
    url.searchParams.set("accept-language", "en");
    url.searchParams.set("lat", roundedLat.toFixed(3));
    url.searchParams.set("lon", roundedLng.toFixed(3));
    const site = process.env.NEXT_PUBLIC_SITE_URL || "https://maslaekarachi.com";
    const res = await fetch(url, {
      headers: { "User-Agent": `Masla-e-Karachi/1.0 (+${site})`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error", // the host is fixed; never follow the answer somewhere else
    });
    if (!res.ok) return null;

    const data = await readSmallJson(res);
    if (!isPlainObject(data) || !isPlainObject(data.address)) return null;
    const a = data.address;
    const area = clean(a.suburb) ?? clean(a.neighbourhood) ?? clean(a.quarter) ?? clean(a.village);
    const town = clean(a.city_district) ?? clean(a.county) ?? clean(a.city) ?? clean(a.state_district);
    if (area || town) return { area: area ?? town ?? "Karachi", town: town ?? area ?? "Karachi" };
    return null;
  } catch {
    return null; // timeout / network problem: fall back to "Karachi"
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<Place | null> {
  // Not a real position: no request at all.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

  // ~100 m grid. The request itself uses the rounded point too, so the answer belongs to the cache key.
  const roundedLat = Math.round(lat * 1000) / 1000;
  const roundedLng = Math.round(lng * 1000) / 1000;
  const key = `${roundedLat.toFixed(3)},${roundedLng.toFixed(3)}`;

  const cached = cache.get(key);
  if (cached) return cached;
  if ((failedUntil.get(key) ?? 0) > Date.now()) return null;

  const running = inFlight.get(key);
  if (running) return running;

  const request = lookup(roundedLat, roundedLng)
    .then((place) => {
      if (place) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
        cache.set(key, place);
        failedUntil.delete(key);
      } else {
        // A temporary failure is retried, but not at once for every new report from the same place.
        if (failedUntil.size >= CACHE_MAX) failedUntil.delete(failedUntil.keys().next().value as string);
        failedUntil.set(key, Date.now() + FAILURE_PAUSE_MS);
      }
      return place;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}
