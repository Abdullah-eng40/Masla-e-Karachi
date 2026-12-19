/**
 * Tiny store for the "Install app" prompt. Browsers (Chrome, Edge, Samsung
 * Internet) fire `beforeinstallprompt` once; we keep that event here so any
 * button can use it later. iPhone / iPad have no such event, so we only
 * detect them and show a hint. Client-side only: every function is safe to
 * call during server render (it just reports "none").
 */

export type InstallState = "installed" | "prompt" | "ios" | "none";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let started = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** Starts listening once. Safe to call many times. */
export function startInstallListener(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // keep it, so our own button decides when to ask
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

// Register as soon as this file loads in the browser, before React hydrates.
startInstallListener();

export function subscribeInstall(onChange: () => void): () => void {
  startInstallListener();
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches;
}

function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/i.test(ua) || iPadOs;
}

/** Snapshot for useSyncExternalStore: returns a plain string so React can compare it. */
export function getInstallState(): InstallState {
  if (installed || isStandalone()) return "installed";
  if (deferred) return "prompt";
  if (isIos()) return "ios";
  return "none";
}

export function getInstallStateOnServer(): InstallState {
  return "none";
}

/** Opens the browser's install dialog. Returns what the visitor chose. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null; // a prompt event can only be used once
  emit();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === "accepted") installed = true;
    emit();
    return choice.outcome;
  } catch {
    emit();
    return "dismissed";
  }
}

/**
 * True inside the browsers built into WhatsApp, Facebook, Instagram, Messenger, TikTok, Snapchat, Line and Android WebViews.
 * Those cannot install a web app, so the visitor is first asked to open the page in Chrome or Safari.
 * The server (and the first client render) answer false, so nothing flashes.
 */
export function getInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Messenger|Snapchat|TikTok|musical_ly|Line\/|; wv\)/i.test(ua);
}

export function getInAppBrowserOnServer(): boolean {
  return false;
}

// ---------- Install bottom sheet: after "Not now" it stays away for 7 days ----------
const BANNER_KEY = "mek-install-banner-until";
const BANNER_PAUSE_MS = 7 * 24 * 60 * 60 * 1000;
let bannerHiddenThisSession = false;

/** true while the sheet must stay hidden (closed less than 7 days ago). Storage may be blocked: then only this visit remembers. */
export function getBannerDismissed(): boolean {
  if (bannerHiddenThisSession) return true;
  try {
    const until = Number(window.localStorage.getItem(BANNER_KEY));
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

export function getBannerDismissedOnServer(): boolean {
  return true;
}

export function dismissBanner(): void {
  bannerHiddenThisSession = true;
  try {
    window.localStorage.setItem(BANNER_KEY, String(Date.now() + BANNER_PAUSE_MS));
  } catch {
    // Storage blocked: the sheet is still hidden for the rest of this visit.
  }
  emit();
}
