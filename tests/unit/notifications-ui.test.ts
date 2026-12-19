import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// renderToStaticMarkup always uses the server snapshot (null). For the bell we want the browser snapshot,
// so useSyncExternalStore is replaced by "call getSnapshot" and a fake window.localStorage supplies the data.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot() };
});

import NotificationBell from "@/components/notifications/NotificationBell";
import { AlertToastView, TOAST_VISIBLE_MS, toastText } from "@/components/notifications/NewAlertToast";
import { NOTIFICATIONS_KEY } from "@/components/notifications/notifications";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const classTokens = (markup: string) => [...markup.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean);

function note(id: string, read: boolean) {
  return { id, code: "MEK-AB3K-7Q", complaintId: "c1", category: "water", fromStatus: "published", toStatus: "in_progress", at: "2026-10-18T10:00:00.000Z", read };
}

describe("NotificationBell", () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: { getItem: (k: string) => data.get(k) ?? null },
    };
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  const render = (locale: "en" | "ur") => renderToStaticMarkup(createElement(NotificationBell, { locale }));

  it("shows the count, the pulse ring and the aria-label when something is unread", () => {
    data.set(NOTIFICATIONS_KEY, JSON.stringify([note("a", false), note("b", false), note("c", true)]));
    const html = render("en");
    expect(html).toContain('aria-label="Notifications, 2 new"');
    expect(html).toMatch(/>2<\/span>/);
    expect(html).toContain("motion-safe:animate-glow-breathe");
    expect(html).toContain('aria-live="polite"');
    expect(html.match(/aria-live="polite"[^>]*>([^<]*)</)![1]).toBe("Notifications, 2 new");
  });

  it("shows 9+ for ten or more unread alerts", () => {
    data.set(NOTIFICATIONS_KEY, JSON.stringify(Array.from({ length: 12 }, (_, i) => note(`n${i}`, false))));
    expect(render("en")).toContain(">9+<");
  });

  it("has no count, no pulse ring and an empty live region when nothing is unread", () => {
    data.set(NOTIFICATIONS_KEY, JSON.stringify([note("a", true)]));
    const html = render("en");
    expect(html).toContain('aria-label="Notifications"');
    expect(html).not.toContain("animate-glow-breathe");
    expect(html).not.toMatch(/bg-neon px-1/);
    expect(html.match(/aria-live="polite"[^>]*>([^<]*)</)![1]).toBe("");
  });

  it("uses the Urdu label on /ur", () => {
    data.set(NOTIFICATIONS_KEY, JSON.stringify([note("a", false)]));
    const html = render("ur");
    expect(html).toContain("اطلاعات، 1 نئی");
    expect(html).toContain('href="/ur/notifications"');
  });

  it("every animation class on the bell is motion-safe", () => {
    data.set(NOTIFICATIONS_KEY, JSON.stringify([note("a", false)]));
    for (const token of classTokens(render("en")).filter((t) => t.includes("animate-"))) expect(token.startsWith("motion-safe:"), token).toBe(true);
  });
});

describe("AlertToastView", () => {
  const view = (locale: "en" | "ur", count: number) => renderToStaticMarkup(createElement(AlertToastView, { locale, count, latestStatus: "in_progress" }));

  it("renders the English text with a status role, a link and a close button", () => {
    const html = view("en", 1);
    expect(html).toContain('role="status"');
    expect(html).toContain("New update");
    expect(html).toContain("Your complaint status is now: In Progress");
    expect(html).toContain('href="/en/notifications"');
    expect(html).toContain('aria-label="Close"');
  });

  it("renders the Urdu text and links to /ur/notifications", () => {
    const html = view("ur", 1);
    expect(html).toContain("نئی اطلاع");
    expect(html).toContain("شکایت کی حالت اب:");
    expect(html).toContain('href="/ur/notifications"');
    expect(html).toContain('aria-label="بند کریں"');
  });

  it("says how many complaints changed when there are several", () => {
    expect(view("en", 3)).toContain("3 of your complaints changed status");
    expect(view("ur", 3)).toContain("آپ کی 3 شکایات کی حالت بدل گئی");
    expect(toastText("en", 2, "in_progress").body).toBe("2 of your complaints changed status");
  });

  it("sits at the bottom start corner with logical classes only (RTL safe) and animates only with motion-safe", () => {
    const html = view("en", 1);
    expect(html).toContain("bottom-4 start-4");
    expect(html).not.toMatch(/(^|\s)(left|right)-\d/);
    for (const token of classTokens(html).filter((t) => t.includes("animate-"))) expect(token.startsWith("motion-safe:"), token).toBe(true);
  });
});

describe("NewAlertToast wiring", () => {
  const src = read("src/components/notifications/NewAlertToast.tsx");

  it("listens to the new-notification event, removes the listener, and hides after about 6 seconds", () => {
    expect(TOAST_VISIBLE_MS).toBe(6000);
    expect(src).toContain("addEventListener(NEW_NOTIFICATION_EVENT");
    expect(src).toContain("removeEventListener(NEW_NOTIFICATION_EVENT");
    expect(src).toContain("window.setTimeout(() => setToast(null), TOAST_VISIBLE_MS)");
    expect(src).toContain("window.clearTimeout(timer)");
    expect(src).toContain("usePathname");
  });

  it("is mounted from NotificationWatcher only, and layout.tsx is untouched by it", () => {
    expect(read("src/components/notifications/NotificationWatcher.tsx")).toContain("<NewAlertToast />");
    expect(read("src/app/[locale]/layout.tsx")).not.toContain("NewAlertToast");
  });
});

describe("NotificationsList last-checked line", () => {
  const src = read("src/app/[locale]/notifications/NotificationsList.tsx");

  it("reads LAST_CHECK_KEY and formats it in Karachi time with Latin digits", () => {
    expect(src).toContain("LAST_CHECK_KEY");
    expect(src).toContain('timeZone: "Asia/Karachi"');
    expect(src).toContain("-u-nu-latn");
    expect(src).toContain("Last checked");
    expect(src).toContain("Alerts are checked every few minutes while this site is open.");
    expect(src).toContain("آخری جانچ");
  });

  it("keeps the existing features", () => {
    for (const keep of ["checkForStatusChanges(true)", "markAllRead", "clearNotifications", "t.localOnly", "t.groupNew", "t.groupEarlier"]) {
      expect(src).toContain(keep);
    }
  });
});
