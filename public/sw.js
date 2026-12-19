/*
 * Masla-e-Karachi service worker. Hand-written, no libraries.
 *
 * It caches ONLY public static files (built JS/CSS/fonts and app icons) plus
 * the offline page. It NEVER caches: /api/* , anything that is not a GET,
 * other websites (Supabase photos, map tiles), video range requests, HTML
 * pages (so admin, officer, tracking and settings pages are never stored), or any response marked no-store / private. Pages always come from
 * the network; when the network is gone, a visitor sees /offline.html.
 *
 * To ship a new worker version, change VERSION (old caches are deleted: the activate step below removes every
 * "mk-" cache that is not the current one). v3 (masla 2), v4 (masla 6A, new small logo + cache headers) and v5 (masla 9, final launch build) and v6 (masla 13: offline page logo is cached, offline files are never trimmed away) and v7 (redesign: new colours on the offline page) force phones to drop old cached JS/CSS chunks.
 */
const VERSION = "v7";
const STATIC_CACHE = `mk-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
// /logo-small.webp is the logo shown on the offline page, so it must be in the cache too (best effort, like the icons).
const PRECACHE = [OFFLINE_URL, "/logo-small.webp", "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_STATIC_ENTRIES = 150;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // The offline page is required; the icons are best effort.
      await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
      await Promise.allSettled(PRECACHE.slice(1).map((url) => cache.add(url)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("mk-") && n !== STATIC_CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

function isStaticAsset(pathname) {
  return pathname.startsWith("/_next/static/") || pathname.startsWith("/icons/") || pathname === "/logo-small.webp";
}

function isPrivate(response) {
  const cc = (response.headers.get("cache-control") || "").toLowerCase();
  return cc.includes("no-store") || cc.includes("private");
}

// The offline page and its files are the oldest entries, so trimming must never remove them.
function isPrecached(request) {
  return PRECACHE.includes(new URL(request.url).pathname);
}

async function trim(cache) {
  const keys = (await cache.keys()).filter((key) => !isPrecached(key));
  for (let i = 0; i < keys.length - MAX_STATIC_ENTRIES; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === "basic" && !isPrivate(response)) {
    try {
      await cache.put(request, response.clone());
      await trim(cache);
    } catch {
      // Storage full or blocked: still return the network response.
    }
  }
  return response;
}

async function pageOrOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    const offline = await cache.match(OFFLINE_URL);
    return offline || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(pageOrOffline(request));
    return;
  }
  if (isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
