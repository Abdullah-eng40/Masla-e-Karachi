"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, buttonBase, buttonVariants, cn, type IconName } from "@/components/ui";
import NotificationBell from "@/components/notifications/NotificationBell";
import LanguageSwitcher from "./LanguageSwitcher";
import { getLocaleFromPathname } from "./locale";
import { OPEN_MENU_EVENT } from "./menu-events";
import { getInstallState, promptInstall, subscribeInstall } from "./pwa-install";
import ThemeToggle from "./ThemeToggle";

/**
 * Small logo for the header and the mobile menu (masla 6A): public/logo-small.webp is the logo cropped to its artwork,
 * 176 x 82 px (about 10 KB) for a logo that is only 36-40 px high, instead of the 500x500 / 113 KB public/logo.png.
 * width/height are the real file size, so the browser reserves the space (no layout shift); the height class sets the
 * shown size. `unoptimized`: the file is already tiny, so it is served as it is (no image-optimizer round trip).
 * Never recoloured or mirrored, also in right-to-left pages. The footer and the intro keep using ./Logo.
 */
function NavLogo({ heightClass, priority = false }: { heightClass: string; priority?: boolean }) {
  return (
    <span className={cn("logo-plate inline-block shrink-0 align-middle", heightClass)}>
      <Image
        src="/logo-small.webp"
        alt="Masla-e-Karachi"
        width={176}
        height={82}
        priority={priority}
        unoptimized
        className="block h-full w-auto max-w-none"
      />
    </span>
  );
}

// `desktop: false` = only in the phone menu (on a computer the logo already goes Home).
const NAV_ITEMS: readonly { href: string; labelEn: string; labelUr: string; icon: IconName; desktop: boolean }[] = [
  { href: "", labelEn: "Home", labelUr: "ہوم", icon: "home", desktop: false },
  { href: "/feed", labelEn: "Feed", labelUr: "فیڈ", icon: "list", desktop: true },
  { href: "/map", labelEn: "Live Map", labelUr: "نقشہ", icon: "map", desktop: true },
  { href: "/track", labelEn: "Track", labelUr: "ٹریک کریں", icon: "route", desktop: true },
  { href: "/my-complaints", labelEn: "My Complaints", labelUr: "میری شکایات", icon: "inbox", desktop: true },
  { href: "/rankings", labelEn: "Rankings", labelUr: "درجہ بندی", icon: "trophy", desktop: true },
];

// The Report link is the one lime fill of the header.
const reportLinkClasses = cn(buttonBase, buttonVariants.primary, "px-5 text-sm");

/** Smallest scroll movement (px) that counts, and how far down the page must be before the phone header may hide. */
const HIDE_DELTA = 8;
const HIDE_AFTER = 96;

/**
 * "Get App" button for phones. Shown until the site runs installed. Android Chrome/Edge: opens the real install dialog.
 * Everything else (iPhone, in-app browsers, no install event yet): goes to the /app page, which explains how to install.
 * The server snapshot says "installed" (= nothing shown), so people who already installed it never see it flash.
 */
function GetAppButton({ base, isUrdu, className, onNavigate }: { base: string; isUrdu: boolean; className?: string; onNavigate?: () => void }) {
  const state = useSyncExternalStore(subscribeInstall, getInstallState, () => "installed" as const);
  if (state === "installed") return null;
  const label = isUrdu ? "ایپ حاصل کریں" : "Get App";
  const classes = cn(buttonBase, buttonVariants.secondary, "px-3.5 text-sm", className);
  const icon = <Icon name="download" size={18} />;
  if (state === "prompt") {
    return (
      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          void promptInstall();
        }}
        className={classes}
      >
        {icon}
        {label}
      </button>
    );
  }
  return (
    <Link href={`${base}/app`} onClick={onNavigate} className={classes}>
      {icon}
      {label}
    </Link>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Sticky site header. Reads the active locale from the URL so labels and
 * links stay correct on /en and /ur. Below the md breakpoint the menu is a
 * full-height drawer (focus trapped, Escape closes, page scroll locked).
 */
export default function Navbar() {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const isUrdu = locale === "ur";
  const base = `/${locale}`;
  // The drawer is "open" only for the page it was opened on, so any route change closes it.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const [closing, setClosing] = useState(false);
  // "settled" = the open animation has had time to finish. From then on the CSS animations are switched off
  // (data-settled), so the drawer is always in its plain visible, clickable final state, even if a browser
  // (in-app browsers, old iPhones) freezes an animation on its first frame.
  const [settled, setSettled] = useState(false);
  const closeTimer = useRef<number | null>(null);
  // Opening is instant; closing first plays the slide-out, then unmounts the drawer.
  // useCallback keeps the function the same between renders (it only changes when `open` or `pathname` does),
  // so it can sit in the focus-trap effect's dependency list without re-running that effect on every render.
  const setOpen = useCallback((value: boolean) => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (value) {
      setClosing(false);
      setSettled(false);
      setOpenAt(pathname);
      return;
    }
    if (!open) return;
    setSettled(false);
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setOpenAt(null);
      setClosing(false);
      closeTimer.current = null;
    }, 280);
  }, [open, pathname]);

  // A pending close timer must never fire after the header is gone.
  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    []
  );

  // Open animation is 320 ms + the last menu item's stagger; after this the drawer is forced to its final state.
  useEffect(() => {
    if (!open || closing) return;
    const timer = window.setTimeout(() => setSettled(true), 700);
    return () => window.clearTimeout(timer);
  }, [open, closing]);
  const drawerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Phone header: slides away while scrolling down, comes back on any scroll up (desktop never hides). Only transform moves.
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let waiting = false;
    const onScroll = () => {
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - last;
        if (y <= 24) setHidden(false);
        else if (Math.abs(delta) > HIDE_DELTA) setHidden(y > HIDE_AFTER && delta > 0);
        if (Math.abs(delta) > HIDE_DELTA) last = y;
        waiting = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // The "More" tab of the bottom bar opens this drawer.
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_MENU_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MENU_EVENT, onOpen);
  }, [setOpen]);

  const reportHref = `${base}/report`;
  const reportLabel = isUrdu ? "مسئلہ رپورٹ کریں" : "Report a Problem";

  useEffect(() => {
    if (!open) return;
    const drawer = drawerRef.current;
    const toggle = toggleRef.current;
    const focusable = () => Array.from(drawer?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    focusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      toggle?.focus();
    };
  }, [open, setOpen]);

  // A rotated tablet / resized window must never stay stuck behind an open overlay.
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpenAt(null);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const isActive = (href: string) => (href === "" ? pathname === base || pathname === "/" : pathname.startsWith(`${base}${href}`));

  return (
    <header
      data-hidden={hidden && !open ? "true" : undefined}
      onFocusCapture={() => setHidden(false)}
      className={cn(
        "sticky top-0 z-40 border-b border-[var(--hairline)] bg-bg",
        "max-lg:motion-safe:transition-transform max-lg:motion-safe:duration-300 max-lg:data-[hidden=true]:-translate-y-full"
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href={base} className="flex shrink-0 items-center rounded-[var(--radius-button)]" aria-label="Masla-e-Karachi">
          <NavLogo heightClass="h-9 sm:h-10" priority />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label={isUrdu ? "مرکزی مینو" : "Primary"}>
          {NAV_ITEMS.filter((item) => item.desktop).map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={`${base}${item.href}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-[var(--radius-button)] px-3 py-2 text-sm font-medium transition-colors duration-200",
                  active ? "text-ink" : "text-ink-2 hover:text-ink"
                )}
              >
                {isUrdu ? item.labelUr : item.labelEn}
                <span
                  className={cn("absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-ink transition-opacity duration-200", active ? "opacity-100" : "opacity-0")}
                  aria-hidden="true"
                />
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <NotificationBell locale={locale} />
          <ThemeToggle />
          <LanguageSwitcher />
          <Link href={reportHref} className={cn(reportLinkClasses, "ms-1")}>
            <Icon name="plus" size={18} />
            {reportLabel}
          </Link>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <GetAppButton base={base} isUrdu={isUrdu} />
          <NotificationBell locale={locale} />
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="mobile-drawer"
            aria-label={isUrdu ? "مینو کھولیں" : "Open menu"}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-ink transition-colors duration-200 hover:border-neon/60 hover:text-neon"
          >
            <Icon name="menu" size={22} />
          </button>
        </div>
      </div>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] lg:hidden"
            data-closing={closing ? "true" : undefined}
            data-settled={settled && !closing ? "true" : undefined}
          >
            <div
              className={cn("drawer-backdrop absolute inset-0 bg-[var(--overlay)]", closing && "drawer-backdrop-out")}
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={drawerRef}
              id="mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={isUrdu ? "مینو" : "Menu"}
              className={cn("drawer-panel absolute inset-y-0 end-0 flex h-dvh w-full flex-col overflow-y-auto overscroll-contain bg-surface-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]", closing && "drawer-panel-out")}
            >
              <div className="relative flex h-16 shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5">
                <NavLogo heightClass="h-9" />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={isUrdu ? "مینو بند کریں" : "Close menu"}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] border border-line text-ink transition-colors duration-200 hover:bg-surface-3"
                >
                  <Icon name="close" size={20} />
                </button>
              </div>

              <nav className="relative flex flex-col px-5 pt-4" aria-label={isUrdu ? "مرکزی مینو" : "Primary"}>
                {NAV_ITEMS.map((item, index) => {
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href || "home"}
                      href={`${base}${item.href}`}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      style={{ "--i": index } as React.CSSProperties}
                      className={cn(
                        "drawer-item group flex min-h-14 items-center gap-4 border-b border-[var(--hairline)] py-2 transition-colors duration-200",
                        active ? "text-ink" : "text-ink-2 hover:text-ink"
                      )}
                    >
                      <span className={cn("numeral w-8 shrink-0 text-sm", active ? "text-neon" : "text-ink-3")} dir="ltr" aria-hidden="true">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="font-display flex-1 text-2xl font-semibold tracking-tight">{isUrdu ? item.labelUr : item.labelEn}</span>
                      <Icon name="arrow-right" size={18} mirror className={cn("transition-transform duration-200 group-hover:translate-x-1 rtl:group-hover:-translate-x-1", active ? "text-ink" : "text-ink-3")} />
                    </Link>
                  );
                })}
              </nav>

              <div className="relative mt-auto flex flex-col gap-4 px-5 pt-8">
                <ThemeToggle variant="segmented" />
                <div className="flex items-center justify-between gap-3">
                  <LanguageSwitcher />
                  <GetAppButton base={base} isUrdu={isUrdu} onNavigate={() => setOpen(false)} />
                </div>
                <Link href={reportHref} className={cn(buttonBase, buttonVariants.primary, "min-h-13 w-full px-6 text-base")} onClick={() => setOpen(false)}>
                  <Icon name="plus" size={20} />
                  {reportLabel}
                </Link>
                <p className="eyebrow text-center">{isUrdu ? "مسئلہ بتائیں، حساب لیں" : "Masla batao, hisaab lo"}</p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}
