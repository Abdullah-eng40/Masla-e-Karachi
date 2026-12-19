/**
 * Theme settings shared by the React toggle (client) and the inline script that runs before first paint (server layout).
 * Kept in a plain module (no "use client") so the server layout can import the script text.
 *
 * Three looks, set as data-theme on <html>:
 *   dark  - default, near black (#0C1010) with lime accent
 *   night - AMOLED: pure black, softer text, no glow, no grain
 *   light - lime tint (#F7FFDE) with black text; lime is only used as a fill there
 * The choice is kept in localStorage only (nothing is sent to a server). Every storage access is inside try/catch.
 */

export const THEMES = ["dark", "night", "light"] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = "dark";
export const THEME_STORAGE_KEY = "mek-theme";
export const THEME_CHANGE_EVENT = "mek-theme-change";

/** Browser bar colour per theme (the --color-bg of that theme). */
export const THEME_COLORS: Record<Theme, string> = {
  dark: "#0C1010",
  night: "#000000",
  light: "#F7FFDE",
};

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/**
 * Runs in <head> before first paint, so a saved Night or Light choice never flashes the dark page first.
 * Same-origin inline script, like the intro script: the CSP is not loosened for it.
 * Dark is also the CSS default, so a visitor without a saved choice needs no attribute at all.
 */
export const THEME_INLINE_SCRIPT = `(function(){try{var c=${JSON.stringify(THEME_COLORS)};var t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}if(!c.hasOwnProperty(t))t=${JSON.stringify(DEFAULT_THEME)};document.documentElement.setAttribute("data-theme",t);var a=function(){var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)m[i].setAttribute("content",c[t])};a();document.addEventListener("DOMContentLoaded",a)}catch(e){}})();`;
