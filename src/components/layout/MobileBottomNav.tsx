"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, cn, type IconName } from "@/components/ui";
import { getLocaleFromPathname } from "./locale";
import { OPEN_MENU_EVENT } from "./menu-events";

const TABS = [
  { key: "home", href: "", icon: "home", en: "Home", ur: "ہوم" },
  { key: "feed", href: "/feed", icon: "list", en: "Feed", ur: "فیڈ" },
  { key: "map", href: "/map", icon: "map", en: "Map", ur: "نقشہ" },
] as const satisfies readonly { key: string; href: string; icon: IconName; en: string; ur: string }[];

// Dashboards for staff have their own layout and no phone tab bar.
const HIDDEN_SECTIONS = ["admin", "official"];

const tabClass =
  "relative flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-xs font-medium transition-colors duration-200 " +
  "focus-visible:outline-[3px] focus-visible:-outline-offset-4 focus-visible:outline-neon";

/**
 * Bottom navigation bar for phones (hidden from 1024px up, where the top header has the links):
 * Home, Feed, a big Report button in the middle, Map, and More (opens the menu drawer of the header).
 * Safe-area aware (home bar), every tap target is at least 44 px, labels are 12 px. It slides away while the on-screen
 * keyboard is open (a form field has focus) so it never covers the field. A spacer of the same height at the end of the
 * page keeps the footer from hiding behind it (rendered on the server too, so nothing jumps when the page loads).
 */
export default function MobileBottomNav() {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const isUrdu = locale === "ur";
  const base = `/${locale}`;
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const isField = (target: EventTarget | null) =>
      target instanceof HTMLElement && (target.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select") || target.isContentEditable);
    const onIn = (event: FocusEvent) => {
      if (isField(event.target)) setTyping(true);
    };
    const onOut = () => setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  const section = pathname.split("/").filter(Boolean)[1];
  if (section && HIDDEN_SECTIONS.includes(section)) return null;

  const isActive = (href: string) => (href === "" ? pathname === base || pathname === "/" : pathname.startsWith(`${base}${href}`));
  const reportLabel = isUrdu ? "رپورٹ" : "Report";
  const reportActive = isActive("/report");

  const renderTab = (tab: (typeof TABS)[number]) => {
    const active = isActive(tab.href);
    return (
      <li key={tab.key}>
        <Link href={`${base}${tab.href}`} aria-current={active ? "page" : undefined} className={cn(tabClass, active ? "text-ink" : "text-ink-3 hover:text-ink")}>
          <span className={cn("absolute inset-x-5 top-0 h-0.5 rounded-full bg-ink transition-opacity duration-200", active ? "opacity-100" : "opacity-0")} aria-hidden="true" />
          <Icon name={tab.icon} size={22} strokeWidth={active ? 2.25 : 1.75} />
          {isUrdu ? tab.ur : tab.en}
        </Link>
      </li>
    );
  };

  return (
    <>
      <div aria-hidden="true" className="h-[calc(4.5rem+env(safe-area-inset-bottom))] shrink-0 lg:hidden" />
      <nav
        aria-label={isUrdu ? "نیچے کا مینو" : "Bottom navigation"}
        data-typing={typing ? "true" : undefined}
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-[var(--hairline)] bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden",
          "motion-safe:transition-transform motion-safe:duration-300 data-[typing=true]:translate-y-full"
        )}
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 items-end">
          {renderTab(TABS[0])}
          {renderTab(TABS[1])}
          <li>
            <Link
              href={`${base}/report`}
              aria-current={reportActive ? "page" : undefined}
              className={cn(tabClass, "-mt-5 text-ink")}
            >
              <span
                className={cn(
                  "flex h-14 w-14 items-center justify-center rounded-full bg-lime text-on-lime ring-4 ring-bg transition-[background-color,transform] duration-200",
                  "motion-safe:active:scale-95",
                  reportActive ? "bg-lime-press" : "hover:bg-lime-hover"
                )}
              >
                <Icon name="plus" size={26} strokeWidth={2.5} />
              </span>
              {reportLabel}
            </Link>
          </li>
          {renderTab(TABS[2])}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
              className={cn(tabClass, "text-ink-3 hover:text-ink")}
            >
              <Icon name="more" size={22} />
              {isUrdu ? "مزید" : "More"}
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
