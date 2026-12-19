import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as introConfig from "@/components/intro/intro-config";
import {
  INTRO_INLINE_SCRIPT,
  INTRO_SEEN_KEY,
  INTRO_SEEN_TTL_MS,
  INTRO_VIDEOS,
  isIntroEntryPath,
  pickIntroVideo,
} from "@/components/intro/intro-config";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("intro splash rules", () => {
  it("plays only from the home page", () => {
    for (const ok of ["/en", "/ur", "/en/", "/ur/"]) expect(isIntroEntryPath(ok)).toBe(true);
    for (const no of ["/en/feed", "/en/map", "/ur/report", "/", "/fr"]) expect(isIntroEntryPath(no)).toBe(false);
  });

  it("keeps the seen mark in localStorage with an expiry, with sessionStorage / cookie / memory fallbacks", () => {
    expect(INTRO_SEEN_KEY).toBe("mek_intro_seen_v3");
    expect(INTRO_SEEN_TTL_MS).toBe(24 * 60 * 60 * 1000);
    for (const script of [INTRO_INLINE_SCRIPT]) {
      expect(script).toContain("localStorage");
      expect(script).toContain("sessionStorage");
      expect(script).toContain("document.cookie");
      expect(script).toContain(INTRO_SEEN_KEY);
    }
    const config = read("src/components/intro/intro-config.ts");
    expect(config).toContain("localStorage.setItem");
    expect(config).toContain("sessionStorage.setItem");
    expect(config).toContain("document.cookie =");
    expect(config).toContain("memorySeenAt");
  });

  it("never removes the seen mark any more (clearIntroSeen is gone)", () => {
    expect("clearIntroSeen" in introConfig).toBe(false);
    expect(read("src/components/intro/intro-config.ts")).not.toContain("clearIntroSeen");
    expect(read("src/components/intro/IntroSplash.tsx")).not.toContain("clearIntroSeen");
  });

  it("inline script has the same home-only rule and a dead-man timer", () => {
    expect(INTRO_INLINE_SCRIPT).toContain('"/en"');
    expect(INTRO_INLINE_SCRIPT).toContain('"/ur"');
    expect(INTRO_INLINE_SCRIPT).toContain("setTimeout");
  });

  it("picks the mobile or desktop video", () => {
    expect(pickIntroVideo(true)).toBe(INTRO_VIDEOS.mobile);
    expect(pickIntroVideo(false)).toBe(INTRO_VIDEOS.desktop);
  });

  it("video and poster files exist and the mp4s are faststart (moov before mdat)", () => {
    for (const v of Object.values(INTRO_VIDEOS)) {
      expect(existsSync(path.join(root, "public", v.poster))).toBe(true);
      const head = readFileSync(path.join(root, "public", v.src)).subarray(0, 65536);
      const moov = head.indexOf("moov");
      const mdat = head.indexOf("mdat");
      expect(moov).toBeGreaterThan(-1);
      expect(mdat === -1 || moov < mdat).toBe(true);
    }
  });

  it("component keeps the accessibility contract", () => {
    const src = read("src/components/intro/IntroSplash.tsx");
    for (const needle of ['role="dialog"', 'aria-modal="true"', "muted", "playsInline", "Escape", "Enter"]) {
      expect(src).toContain(needle);
    }
  });

  it("layout mounts the intro and the inline script", () => {
    const layout = read("src/app/[locale]/layout.tsx");
    expect(layout).toContain("<IntroSplash />");
    expect(layout).toContain("INTRO_INLINE_SCRIPT");
    // React 19 error fix: plain <script> tags only inside <head> of the server layout (next/script in the body logs
    // "Encountered a script tag while rendering React component").
    expect(layout).not.toContain("next/script");
    expect(layout).toContain('id="intro-inline"');
    expect(layout).toContain('id="theme-inline"');
    expect(layout.indexOf("<head>")).toBeLessThan(layout.indexOf('id="intro-inline"'));
    expect(layout.indexOf('id="intro-inline"')).toBeLessThan(layout.indexOf("</head>"));
    expect(layout).toContain('id="app-shell"');
  });
});


describe("seen mark behaviour (masla 3)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.useRealTimers();
  });

  function stubBrowser(opts: { local?: "ok" | "blocked"; session?: "ok" | "blocked"; cookies?: "ok" | "blocked"; path?: string } = {}) {
    const mem = (kind: "ok" | "blocked" | undefined) => {
      const data = new Map<string, string>();
      return {
        getItem: (k: string) => {
          if (kind === "blocked") throw new Error("blocked");
          return data.get(k) ?? null;
        },
        setItem: (k: string, v: string) => {
          if (kind === "blocked") throw new Error("blocked");
          data.set(k, v);
        },
        removeItem: (k: string) => {
          data.delete(k);
        },
      };
    };
    const cookieJar = new Map<string, string>();
    const doc: { documentElement: { classList: Set<string> & { add(c: string): void; remove(c: string): void }; hasAttribute(): boolean }; cookie: string } = {
      documentElement: {
        classList: Object.assign(new Set<string>(), {}) as never,
        hasAttribute: () => false,
      },
      get cookie() {
        return Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`).join("; ");
      },
      set cookie(value: string) {
        if (opts.cookies === "blocked") return;
        const [pair] = value.split(";");
        const i = pair.indexOf("=");
        cookieJar.set(pair.slice(0, i), pair.slice(i + 1));
      },
    } as never;
    const classes = new Set<string>();
    doc.documentElement.classList = {
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
    } as never;
    const win = {
      localStorage: mem(opts.local),
      sessionStorage: mem(opts.session),
      location: { protocol: "https:", pathname: opts.path ?? "/en" },
    };
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("localStorage", win.localStorage);
    vi.stubGlobal("sessionStorage", win.sessionStorage);
    vi.stubGlobal("location", win.location);
    return { classes, win };
  }

  const runInline = () => new Function(INTRO_INLINE_SCRIPT)();

  it("isSeenStamp: valid for 24 hours, then expired; garbage and future clocks are ignored", () => {
    const now = 1_800_000_000_000;
    expect(introConfig.isSeenStamp(String(now - 1000), now)).toBe(true);
    expect(introConfig.isSeenStamp(String(now - INTRO_SEEN_TTL_MS - 1), now)).toBe(false);
    expect(introConfig.isSeenStamp("1", now)).toBe(false);
    expect(introConfig.isSeenStamp("abc", now)).toBe(false);
    expect(introConfig.isSeenStamp(null, now)).toBe(false);
    expect(introConfig.isSeenStamp(String(now + 10 * 60_000), now)).toBe(false);
  });

  it("is safe on the server (no window)", () => {
    expect(introConfig.hasSeenIntro()).toBe(false);
    expect(() => introConfig.markIntroSeen()).not.toThrow();
  });

  it("first visit shows the intro, every later check (refresh, back to home) does not", async () => {
    const { classes } = stubBrowser();
    const cfg = await import("@/components/intro/intro-config");
    runInline();
    expect(classes.has("intro-pending")).toBe(true); // first open on home: intro
    expect(cfg.hasSeenIntro()).toBe(false);
    cfg.markIntroSeen();
    expect(cfg.hasSeenIntro()).toBe(true);
    classes.clear();
    runInline();
    expect(classes.has("intro-pending")).toBe(false); // refresh / back on home: no intro
  });

  it("the inline script and React agree on every storage combination", async () => {
    for (const blocked of [
      { local: "blocked" as const },
      { local: "blocked" as const, session: "blocked" as const },
    ]) {
      vi.resetModules();
      const { classes } = stubBrowser(blocked);
      const cfg = await import("@/components/intro/intro-config");
      cfg.markIntroSeen();
      expect(cfg.hasSeenIntro()).toBe(true);
      runInline();
      // localStorage blocked -> sessionStorage or cookie still remembers it
      expect(classes.has("intro-pending")).toBe(false);
    }
  });

  it("when ALL storage and cookies are blocked, the in-memory mark still stops in-site repeats", async () => {
    stubBrowser({ local: "blocked", session: "blocked", cookies: "blocked" });
    const cfg = await import("@/components/intro/intro-config");
    expect(cfg.hasSeenIntro()).toBe(false);
    expect(() => cfg.markIntroSeen()).not.toThrow();
    expect(cfg.hasSeenIntro()).toBe(true);
    expect(() => runInline()).not.toThrow();
  });

  it("an expired mark plays the intro again; other pages never start it", async () => {
    const { classes, win } = stubBrowser();
    win.localStorage.setItem(INTRO_SEEN_KEY, String(Date.now() - INTRO_SEEN_TTL_MS - 5000));
    runInline();
    expect(classes.has("intro-pending")).toBe(true);
    classes.clear();
    win.location.pathname = "/en/feed";
    runInline();
    expect(classes.has("intro-pending")).toBe(false);
  });
});


describe("video choice, fallback and file weight (masla 4)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const splash = readFileSync(path.join(process.cwd(), "src/components/intro/IntroSplash.tsx"), "utf8");
  const mobileFile = path.join(process.cwd(), "public/video/masle-karachi-intro-mobile.mp4");
  const desktopFile = path.join(process.cwd(), "public/video/masle-karachi-intro-desktop.mp4");

  it("phones, tablets and portrait screens get the mobile video; wide landscape screens get the desktop one", () => {
    expect(introConfig.INTRO_MOBILE_QUERY).toContain("max-width: 1023px");
    expect(introConfig.INTRO_MOBILE_QUERY).toContain("orientation: portrait");
    const queryResult = (matches: boolean) => vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: q === introConfig.INTRO_MOBILE_QUERY && matches }) });
    queryResult(true);
    expect(introConfig.isMobileIntroViewport()).toBe(true);
    queryResult(false);
    expect(introConfig.isMobileIntroViewport()).toBe(false);
    // never throws without matchMedia or when matchMedia throws
    vi.stubGlobal("window", {});
    expect(introConfig.isMobileIntroViewport()).toBe(false);
    vi.stubGlobal("window", { matchMedia: () => { throw new Error("nope"); } });
    expect(introConfig.isMobileIntroViewport()).toBe(false);
  });

  it("waits a shorter time on a slow connection or with Data Saver, never throws", () => {
    vi.stubGlobal("navigator", {});
    expect(introConfig.introStartTimeoutMs()).toBe(introConfig.INTRO_START_TIMEOUT_MS);
    vi.stubGlobal("navigator", { connection: { effectiveType: "2g" } });
    expect(introConfig.introStartTimeoutMs()).toBe(introConfig.INTRO_START_TIMEOUT_SLOW_MS);
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    expect(introConfig.introStartTimeoutMs()).toBe(introConfig.INTRO_START_TIMEOUT_SLOW_MS);
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g" } });
    expect(introConfig.introStartTimeoutMs()).toBe(introConfig.INTRO_START_TIMEOUT_MS);
    expect(introConfig.INTRO_START_TIMEOUT_SLOW_MS).toBeLessThan(introConfig.INTRO_START_TIMEOUT_MS);
  });

  it("the video element is built for phones: muted, inline, preload, typed source, poster", () => {
    for (const token of ["muted", "playsInline", "autoPlay", 'preload="auto"', "poster={source.poster}", 'type="video/mp4"']) {
      expect(splash).toContain(token);
    }
    // the muted attribute is also written by hand (React only sets the property) before play()
    expect(splash).toContain('video.setAttribute("muted", "")');
    expect(splash).toContain('video.setAttribute("playsinline", "")');
  });

  it("any playback failure shows a logo screen for about 1.5 s, then the site; Skip stays visible", () => {
    expect(introConfig.INTRO_FALLBACK_MS).toBe(1500);
    expect(splash).toMatch(/attempt\.catch/);
    expect(splash).toContain("AbortError");
    expect(splash).toContain("onError={showFallback}");
    expect(splash).toMatch(/<source[^>]*onError=\{showFallback\}/);
    expect(splash).toContain("<Logo");
    expect(splash).toContain('data-testid="intro-fallback"');
    expect(splash).toContain("window.setTimeout(finish, INTRO_FALLBACK_MS)");
    // Skip button is outside the fallback / video conditions
    expect(splash.indexOf("className=\"intro-skip\"")).toBeGreaterThan(splash.indexOf("data-testid=\"intro-fallback\""));
    // the mark is still never removed
    expect(splash).not.toContain("clearIntroSeen");
  });

  it("the intro videos are light enough for mobile data and start streaming at once", () => {
    expect(statSync(mobileFile).size).toBeLessThan(1_500_000); // target ~1 MB or less
    expect(statSync(desktopFile).size).toBeLessThan(3_000_000);
    expect(existsSync(path.join(process.cwd(), "scripts/optimize-intro-video.sh"))).toBe(true);
    const script = readFileSync(path.join(process.cwd(), "scripts/optimize-intro-video.sh"), "utf8");
    for (const flag of ["libx264", "yuv420p", "+faststart", "-an", "set -euo pipefail"]) expect(script).toContain(flag);
  });
});
