"use client";

import { useCallback, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Icon, cn } from "@/components/ui";
import type { IconName } from "@/components/ui";
import { getMessages, formatMessage } from "@/messages";
import { getLocaleFromPathname } from "./locale";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_CHANGE_EVENT,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  isTheme,
  type Theme,
} from "./theme-config";

const THEME_ICON: Record<Theme, IconName> = { dark: "moon", night: "moon-star", light: "sun" };

function readTheme(): Theme {
  const value = document.documentElement.getAttribute("data-theme");
  return isTheme(value) ? value : DEFAULT_THEME;
}

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Applies a theme to the page, the browser bar colour and (when allowed) localStorage. Never throws. */
export function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", THEME_COLORS[theme]));
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* private mode or blocked storage: the choice still applies until the page closes */
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export interface ThemeToggleProps {
  /** "cycle": one icon button that steps dark, night, light (navbar). "segmented": three labelled options (settings). */
  variant?: "cycle" | "segmented";
  className?: string;
}

/**
 * Dark / Night / Light switcher. The current theme is read from <html data-theme> (set before first paint by the
 * inline script), so the server render always says "dark" and the real value is picked up right after hydration:
 * no hydration warning and no flash.
 */
export default function ThemeToggle({ variant = "cycle", className }: ThemeToggleProps) {
  const pathname = usePathname();
  const locale = getLocaleFromPathname(pathname);
  const t = getMessages(locale).theme;
  const theme = useSyncExternalStore(subscribe, readTheme, () => DEFAULT_THEME);

  const labelOf = useCallback((value: Theme) => t[value], [t]);
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];

  if (variant === "segmented") {
    return (
      <div role="radiogroup" aria-label={t.label} className={cn("grid grid-cols-3 gap-2", className)}>
        {THEMES.map((value) => {
          const selected = value === theme;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => applyTheme(value)}
              className={cn(
                "flex min-h-11 flex-col items-start gap-1 rounded-[var(--radius-input)] border p-3 text-start transition-[background-color,border-color,color,transform] duration-200 motion-safe:active:scale-[0.98]",
                "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon",
                selected ? "border-neon bg-surface-3 text-ink" : "border-line bg-surface-1 text-ink-2 hover:border-ink-3 hover:text-ink"
              )}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icon name={THEME_ICON[value]} size={18} className={selected ? "text-neon" : undefined} />
                {labelOf(value)}
              </span>
              <span className="text-xs text-ink-3">{t[`${value}Hint` as const]}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      aria-label={formatMessage(t.change, { name: labelOf(theme) })}
      title={labelOf(theme)}
      className={cn(
        "inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] border border-transparent text-ink-2 transition-[background-color,color,transform] duration-200",
        "hover:bg-surface-3 hover:text-ink focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-neon motion-safe:active:scale-[0.94]",
        className
      )}
    >
      <Icon name={THEME_ICON[theme]} size={20} />
    </button>
  );
}
