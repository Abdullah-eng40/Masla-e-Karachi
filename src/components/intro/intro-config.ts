/**
 * Intro video settings shared by the React component and the inline script
 * that runs before React (so there is no flash of the home page).
 *
 * Rule (masla 3): the intro plays ONCE when the website is opened, and only when that first page is the home page
 * (/en or /ur). After that it never plays again for INTRO_SEEN_TTL_MS (24 hours): not on refresh, not when coming back
 * to home from another page, not from the logo / menu, and not when the video fails, is blocked or times out
 * (the "seen" mark is NEVER removed any more). The mark is kept in several places, because some phone browsers
 * (WhatsApp / Facebook in-app browsers, private mode) block some of them: localStorage -> sessionStorage -> cookie ->
 * an in-memory variable. Every storage access is inside try/catch.
 */

export const INTRO_SEEN_KEY = "mek_intro_seen_v3";
/** Old keys: v1 was a localStorage flag that never expired, v2 a sessionStorage flag. Both are removed once. */
export const INTRO_LEGACY_KEY = "mek_intro_seen_v1";
export const INTRO_LEGACY_SESSION_KEY = "mek_intro_seen_v2";

/** How long a "seen" mark is valid. 24 hours by default; use 7 * 24 * 60 * 60 * 1000 for 7 days. */
export const INTRO_SEEN_TTL_MS = 24 * 60 * 60 * 1000;

/** Only these paths (with or without a trailing slash) may start the intro. */
export const INTRO_ENTRY_PATHS = ["/en", "/ur"] as const;

/**
 * Phones, tablets and any portrait screen get the portrait (720x1280) video; only wide landscape screens (laptops,
 * desktops, landscape tablets of 1024 px and more) get the 1920x1080 one. 1023 px matches the site's own "lg"
 * breakpoint (where the hamburger menu turns into the full menu), so an iPad in portrait no longer gets the desktop video.
 */
export const INTRO_MOBILE_QUERY = "(max-width: 1023px), (orientation: portrait)";

export const INTRO_VIDEOS = {
  desktop: { src: "/video/masle-karachi-intro-desktop.mp4", poster: "/video/intro-desktop-poster.jpg" },
  mobile: { src: "/video/masle-karachi-intro-mobile.mp4", poster: "/video/intro-mobile-poster.jpg" },
} as const;

/** The overlay is removed after this long even if the video never starts (normal connection). */
export const INTRO_START_TIMEOUT_MS = 12000;
/** Same, for a visibly slow connection (2G / Data Saver): the site must not stay hidden for long. */
export const INTRO_START_TIMEOUT_SLOW_MS = 6000;
export const INTRO_FADE_MS = 500;
/** If the video cannot play, a branded logo screen is shown this long, then the site fades in. */
export const INTRO_FALLBACK_MS = 1500;

export const INTRO_HTML_CLASS = "intro-pending";

export type IntroKind = keyof typeof INTRO_VIDEOS;

export function isIntroEntryPath(pathname: string): boolean {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (INTRO_ENTRY_PATHS as readonly string[]).includes(clean);
}

export function pickIntroVideo(isMobile: boolean) {
  return isMobile ? INTRO_VIDEOS.mobile : INTRO_VIDEOS.desktop;
}

/** True if this screen should get the mobile video. Never throws: on the server / without matchMedia it says "desktop". */
export function isMobileIntroViewport(): boolean {
  try {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia(INTRO_MOBILE_QUERY).matches;
  } catch {
    return false;
  }
}

/**
 * How long to wait for the video to start. Normal: INTRO_START_TIMEOUT_MS. Slow (2G / slow-2g) or Data Saver on:
 * INTRO_START_TIMEOUT_SLOW_MS. Never throws. After the timeout the site opens and the "seen" mark stays (masla 3).
 */
export function introStartTimeoutMs(): number {
  try {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g") {
      return INTRO_START_TIMEOUT_SLOW_MS;
    }
  } catch {
    // no connection info: use the normal timeout
  }
  return INTRO_START_TIMEOUT_MS;
}

/**
 * A stored mark is the time (ms since 1970) the intro was first attempted. It counts as "seen" while it is younger than
 * INTRO_SEEN_TTL_MS. A mark from the future (phone clock was set back) is ignored. The inline script below has the same rule.
 */
export function isSeenStamp(value: string | null | undefined, now: number = Date.now()): boolean {
  if (!value) return false;
  const stamp = Number(value);
  if (!Number.isFinite(stamp) || stamp <= 0) return false;
  if (stamp > now + 60_000) return false;
  return now - stamp < INTRO_SEEN_TTL_MS;
}

// Last fallback when every kind of storage is blocked: lasts for this page load / in-site navigation.
let memorySeenAt = 0;

function readCookie(): string | null {
  const parts = document.cookie.split("; ");
  for (const part of parts) {
    if (part.indexOf(`${INTRO_SEEN_KEY}=`) === 0) return part.slice(INTRO_SEEN_KEY.length + 1);
  }
  return null;
}

/** True if the intro has already been attempted in the last INTRO_SEEN_TTL_MS. Safe on the server (returns false). */
export function hasSeenIntro(): boolean {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  if (memorySeenAt > 0 && isSeenStamp(String(memorySeenAt), now)) return true;
  try {
    if (isSeenStamp(window.localStorage.getItem(INTRO_SEEN_KEY), now)) return true;
  } catch {
    // blocked: try the next place
  }
  try {
    if (isSeenStamp(window.sessionStorage.getItem(INTRO_SEEN_KEY), now)) return true;
  } catch {
    // blocked: try the next place
  }
  try {
    if (isSeenStamp(readCookie(), now)) return true;
  } catch {
    // blocked: nothing more to try
  }
  return false;
}

/** Remember that the intro was attempted. Written to every place that works. Never removed again. Safe on the server. */
export function markIntroSeen(): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  memorySeenAt = now;
  const stamp = String(now);
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, stamp);
  } catch {
    // blocked storage: the next place is enough
  }
  try {
    window.sessionStorage.setItem(INTRO_SEEN_KEY, stamp);
  } catch {
    // blocked storage: the next place is enough
  }
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${INTRO_SEEN_KEY}=${stamp}; max-age=${Math.floor(INTRO_SEEN_TTL_MS / 1000)}; path=/; SameSite=Lax${secure}`;
  } catch {
    // cookies blocked: the in-memory mark is enough for this page load
  }
}

export function removeLegacyKey(): void {
  try {
    window.localStorage.removeItem(INTRO_LEGACY_KEY);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.removeItem(INTRO_LEGACY_SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * The intro is a short muted video, so it is NOT blocked by "reduce motion" or
 * "data saver" settings any more (many Windows/Android phones have those on by
 * default, which silently hid the video for everybody). The Skip button stays.
 */
export function introBlockedByPreference(): boolean {
  return false;
}

/**
 * Written as a plain script tag in <head> of the server layout so it runs before first paint. If this visit may play the intro it adds
 * the class that shows the overlay. Same rules as the React code above: home page only, and not when a valid "seen" mark
 * exists in localStorage, sessionStorage or the cookie (same key, same time-to-live, same future-clock rule).
 * The dead-man timer removes the class if React never takes over.
 */
export const INTRO_INLINE_SCRIPT = `(function(){try{
var d=document.documentElement,p=location.pathname.replace(/\\/+$/,"")||"/";
if(p!=="/en"&&p!=="/ur")return;
var k="${INTRO_SEEN_KEY}",ttl=${INTRO_SEEN_TTL_MS},now=Date.now();
function ok(v){var t=Number(v);return !!v&&isFinite(t)&&t>0&&t<=now+60000&&now-t<ttl}
try{if(ok(localStorage.getItem(k)))return}catch(e){}
try{if(ok(sessionStorage.getItem(k)))return}catch(e){}
try{var c=document.cookie.split("; ");for(var i=0;i<c.length;i++){if(c[i].indexOf(k+"=")===0&&ok(c[i].slice(k.length+1)))return}}catch(e){}
d.classList.add("${INTRO_HTML_CLASS}");
setTimeout(function(){if(!d.hasAttribute("data-intro-live"))d.classList.remove("${INTRO_HTML_CLASS}")},${INTRO_START_TIMEOUT_MS + 3000});
}catch(e){}})();`;
