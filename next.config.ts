import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Supabase host for next/image and CSP. Empty env must never crash the build.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
let supabaseHost: string | null = null;
let supabaseOrigin: string | null = null;
try {
  if (supabaseUrl) {
    const u = new URL(supabaseUrl);
    supabaseHost = u.hostname;
    supabaseOrigin = u.origin;
  }
} catch {
  // Invalid URL in env: fall back to the generic *.supabase.co pattern below.
}

// Photos and videos are loaded straight from the project's own storage host. The wildcard
// "*.supabase.co" (ANY Supabase project in the world) is used ONLY as a fallback while the env
// variable is missing or invalid; with a valid NEXT_PUBLIC_SUPABASE_URL only that one origin is allowed.
const supabaseSources = supabaseOrigin ?? "https://*.supabase.co";

// Content-Security-Policy. Allowed: self, Supabase storage (photos/videos only), OpenStreetMap
// map tiles and Cloudflare Turnstile. Fonts are local files and Leaflet comes from the npm package,
// so no font host and no CDN is allowed.
// connect-src (what scripts may call with fetch) is only 'self' + Turnstile: the browser never talks
// to Supabase (server-side only) and never to Nominatim (the server does the name lookup), so neither
// is listed. If a script is ever injected it therefore cannot send data to a third-party host.
// 'unsafe-inline' for scripts is kept on purpose, after checking the alternatives (phase 6 of the final touch):
//  - A nonce needs a fresh value on EVERY request, which makes every page dynamic. That would undo the
//    page caching of the home, map and ranking pages (phase 2) and make a slow database slow the whole site.
//  - Hashes do not work either: Next.js writes inline bootstrap scripts whose content changes with every build,
//    and the intro script and the JSON-LD blocks differ per page, so a fixed hash list would break the site.
// What limits the damage instead (so an injected script cannot do much): object-src 'none', base-uri 'self',
// form-action 'self', frame-ancestors 'none', and connect-src that allows only this site and Turnstile, so a
// script cannot send data to any other host. User text is always rendered by React (escaped), never as HTML.
// See docs/security/SEC-4-infra.md for the earlier decision.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseSources} https://tile.openstreetmap.org https://*.tile.openstreetmap.org`,
  "font-src 'self' data:",
  "connect-src 'self' https://challenges.cloudflare.com",
  `media-src 'self' blob: ${supabaseSources}`,
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // OSM tile servers need a Referer, so send at least the origin cross-site.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera (photo/video) and GPS are used by the report form; everything else the site never needs is switched off.
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), midi=(), browsing-topics=()",
  },
  // A page of ours cannot be reached by a window opened from another site (blocks cross-window attacks).
  // The map, the captcha (an iframe) and the intro video do not use pop-up windows, so nothing depends on sharing.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Old Flash / PDF clients may not read policy files from this site.
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // DEV ONLY (ignored by `next build` / production). `npm run dev` refuses the JavaScript files of any page opened from
  // another device by IP (for example the phone at http://192.168.1.5:3000). The page then shows but never hydrates:
  // the menu button does nothing and everything looks slow. These home-network ranges are allowed so the phone works.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "172.17.*.*", "172.18.*.*", "172.19.*.*", "172.2*.*.*", "172.30.*.*", "172.31.*.*", "*.local"],
  // gzip/brotli for HTML, JS, CSS and JSON (this is Next.js's default; written out so nobody switches it off by accident).
  compress: true,
  images: {
    // Smaller files for modern browsers; older ones still get the original format.
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      supabaseHost
        ? { protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }
        : { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Intro videos. The file names have no hash, so a replaced video MUST get a new
        // file name (for example ...-v2.mp4) and the new name must be set in
        // src/components/intro/intro-config.ts, otherwise returning visitors keep the old file.
        source: "/video/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // App icons: file names have no hash, so no "immutable"; 30 days, then the browser revalidates.
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
      },
      {
        // Site images in public/ (small logo for the navbar, full logo, partner logo): 30 days, then a quick re-check;
        // stale-while-revalidate shows the cached copy at once while the new one is fetched. Not "immutable": these file
        // names have no hash, so a replaced logo must still reach visitors. The favicon is NOT listed on purpose
        // (Next.js manages favicon.ico / icon.png itself). Built JS/CSS/fonts under /_next/static are already immutable.
        source: "/:file(logo-small\\.webp|logo\\.png|bano-qabil\\.png)",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }],
      },
      {
        // The worker file must never be cached by the browser, or updates would not arrive.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
