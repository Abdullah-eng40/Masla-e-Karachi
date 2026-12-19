"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Logo from "@/components/layout/Logo";
import {
  INTRO_FADE_MS,
  INTRO_FALLBACK_MS,
  INTRO_HTML_CLASS,
  hasSeenIntro,
  introBlockedByPreference,
  introStartTimeoutMs,
  isIntroEntryPath,
  isMobileIntroViewport,
  markIntroSeen,
  pickIntroVideo,
  removeLegacyKey,
} from "./intro-config";

type Source = { src: string; poster: string };

const SHELL_ID = "app-shell";
// Hard cap (masla 2): the longest intro video is ~11 s. Whatever goes wrong (video stalls half way on a slow phone,
// no "ended" event, no error), the intro is forced to finish after this time, so the page (and the hamburger menu inside
// #app-shell) can never stay inert/blocked. Kept here on purpose, so intro-config.ts stays untouched by that rule.
const INTRO_MAX_MS = 15000;

/**
 * Full-screen intro video. Lives in the shared layout, so the decision is made
 * ONCE when the visit opens (first mount), never again on client navigation.
 *
 * Failure of any kind (blocked autoplay, play() rejected, video / source error) shows a clean branded logo screen for
 * about 1.5 s and then fades into the site (masla 4). A slow start (timeout) goes straight to the site. In every case
 * the "seen" mark stays (masla 3), the site is never left blocked (masla 2), and the Skip button is always visible.
 */
export default function IntroSplash() {
  const pathname = usePathname();
  const entryPath = useRef(pathname);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [fallback, setFallback] = useState(false);
  const skipRef = useRef<HTMLButtonElement>(null);
  const decisionRef = useRef<boolean | null>(null);
  const startedRef = useRef(false);
  const doneRef = useRef(false);
  const fallbackRef = useRef(false);
  const fallbackTimer = useRef<number | null>(null);
  const isUrdu = pathname.startsWith("/ur");

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (fallbackTimer.current) {
      window.clearTimeout(fallbackTimer.current);
      fallbackTimer.current = null;
    }
    setLeaving(true);
    window.setTimeout(() => {
      const html = document.documentElement;
      html.classList.remove(INTRO_HTML_CLASS);
      html.removeAttribute("data-intro-live");
      const shell = document.getElementById(SHELL_ID);
      if (shell) shell.inert = false;
      setSource(null);
    }, INTRO_FADE_MS);
  }, []);

  // The video cannot play: show the logo screen for INTRO_FALLBACK_MS, then fade into the site.
  const showFallback = useCallback(() => {
    if (doneRef.current || fallbackRef.current) return;
    fallbackRef.current = true;
    setFallback(true);
    fallbackTimer.current = window.setTimeout(finish, INTRO_FALLBACK_MS);
  }, [finish]);

  useEffect(() => {
    const html = document.documentElement;
    removeLegacyKey();

    // Decide once (a ref survives React Strict Mode's second effect run in dev).
    if (decisionRef.current === null) {
      // The inline head script already decided before first paint (it adds the intro-pending class only for a first
      // visit on the home page). Requiring the class here means the video can never start while the overlay is hidden.
      decisionRef.current =
        isIntroEntryPath(entryPath.current) &&
        !hasSeenIntro() &&
        !introBlockedByPreference() &&
        html.classList.contains(INTRO_HTML_CLASS);
      // The intro attempt starts now (or this visit started on another page): remember it right away, whatever page it
      // started on and whatever happens to the video later. The mark is never removed again.
      markIntroSeen();
    }
    const eligible = decisionRef.current;

    if (!eligible) {
      html.classList.remove(INTRO_HTML_CLASS);
      const idleShell = document.getElementById(SHELL_ID);
      if (idleShell) idleShell.inert = false;
      return;
    }

    // Video is chosen once per page load and never changes on resize / rotation.
    setSource(pickIntroVideo(isMobileIntroViewport()));
    html.setAttribute("data-intro-live", "");
    const shell = document.getElementById(SHELL_ID);
    if (shell) shell.inert = true;
    skipRef.current?.focus();

    // Slow start: the video never really began, so just show the site. The "seen" mark is NOT removed (masla 3),
    // otherwise the intro would come back again and again on slow phones.
    const timer = window.setTimeout(() => {
      if (!startedRef.current) finish();
    }, introStartTimeoutMs());

    // Safety net: force the intro to end after INTRO_MAX_MS no matter what the video does.
    const maxTimer = window.setTimeout(finish, INTRO_MAX_MS);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") finish();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(maxTimer);
      document.removeEventListener("keydown", onKey);
      // Unmount / Strict Mode re-run: the shell must never stay inert behind a gone intro
      // (the effect sets it again on its next run if the intro is still live).
      const liveShell = document.getElementById(SHELL_ID);
      if (liveShell) liveShell.inert = false;
    };
  }, [finish]);

  useEffect(() => {
    const video = videoRef.current;
    if (!source || !video) return;
    // iOS / Android only autoplay a video that is muted AND inline; React sets `muted` as a property, so the
    // attribute is written here as well, before play() is called.
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    const attempt = video.play();
    if (attempt !== undefined) {
      attempt.catch((error: unknown) => {
        // AbortError = the browser interrupted play() itself (the autoplay attribute carries on); anything else
        // (NotAllowedError: autoplay blocked / low power / data saver) means the video will not play: logo screen.
        if (error instanceof DOMException && error.name === "AbortError") return;
        showFallback();
      });
    }
  }, [source, showFallback]);

  return (
    <div
      className={`intro-overlay${leaving ? " intro-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={isUrdu ? "تعارفی ویڈیو" : "Intro video"}
      dir="ltr"
    >
      {source && !fallback && (
        <video
          ref={videoRef}
          className="intro-video"
          poster={source.poster}
          muted
          playsInline
          autoPlay
          preload="auto"
          onLoadedData={() => {
            videoRef.current?.play().catch(() => {});
          }}
          onPlaying={() => {
            startedRef.current = true;
            markIntroSeen();
          }}
          onEnded={finish}
          onError={showFallback}
        >
          {/* Explicit type lets the phone decide at once if it can play the file; an error on <source> = cannot. */}
          <source src={source.src} type="video/mp4" onError={showFallback} />
        </video>
      )}
      {fallback && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-bg-deep px-6 text-center motion-safe:animate-fade-in"
          data-testid="intro-fallback"
        >
          <div className="bg-grid absolute inset-0" aria-hidden="true" />
          <div className="relative flex flex-col items-center gap-6">
            <Logo heightClass="h-20 sm:h-28" priority />
            <p className="heading-2 max-w-md text-ink">{isUrdu ? "مسئلہ بتائیں، حساب لیں" : "Masla batao, hisaab lo"}</p>
          </div>
          {/* A thin lime line fills over the time the screen stays (transform only; with reduced motion it is simply full). */}
          <span className="absolute inset-x-0 bottom-0 h-1 origin-left bg-lime motion-safe:animate-[intro-load_1500ms_linear_both]" aria-hidden="true" />
        </div>
      )}
      <button ref={skipRef} type="button" className="intro-skip" onClick={finish}>
        {isUrdu ? "چھوڑیں" : "Skip"}
      </button>
    </div>
  );
}
