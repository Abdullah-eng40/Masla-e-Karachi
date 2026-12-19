import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";

// The component only needs the current path (for the language) and a router; effects do not run on the server.
let currentPath = "/en/report";
vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
  useRouter: () => ({ push: () => {} }),
}));

const CODE = "MEK-7Q4X-2H9D";
const source = readFileSync(path.join(process.cwd(), "src/components/report/TrackingCodeDisplay.tsx"), "utf8");

async function render(pathname: string) {
  currentPath = pathname;
  const { default: TrackingCodeDisplay } = await import("@/components/report/TrackingCodeDisplay");
  return renderToStaticMarkup(createElement(TrackingCodeDisplay, { code: CODE, onReportAnother: () => {} }));
}

describe("review notice next to the tracking code (masla 8)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("both languages have the two new texts, and they are real translations", () => {
    for (const messages of [en, ur]) {
      expect(messages.report.pendingReviewTitle.trim().length).toBeGreaterThan(5);
      expect(messages.report.pendingReviewNotice.trim().length).toBeGreaterThan(30);
    }
    expect(ur.report.pendingReviewNotice).not.toBe(en.report.pendingReviewNotice);
    expect(ur.report.pendingReviewNotice).toMatch(/[\u0600-\u06FF]/); // Urdu script
    // the English text uses the real names of the pages
    expect(en.report.pendingReviewNotice).toContain("Feed");
    expect(en.report.pendingReviewNotice).toContain("Track");
    expect(en.report.pendingReviewNotice).toContain("My Complaints");
  });

  it("English page: shows the notice together with the code", async () => {
    const html = await render("/en/report");
    expect(html).toContain('data-testid="pending-review-notice"');
    expect(html).toContain(en.report.pendingReviewTitle);
    expect(html).toContain(en.report.pendingReviewNotice);
    expect(html).toContain(CODE);
  });

  it("Urdu page: shows the Urdu notice together with the code", async () => {
    const html = await render("/ur/report");
    expect(html).toContain(ur.report.pendingReviewTitle);
    expect(html).toContain(ur.report.pendingReviewNotice);
    expect(html).not.toContain(en.report.pendingReviewNotice);
    expect(html).toContain(CODE);
  });

  it("the notice is mobile-safe: full width, wraps long words, icon does not shrink, follows text direction", async () => {
    const html = await render("/en/report");
    const notice = html.slice(html.indexOf('data-testid="pending-review-notice"') - 60, html.indexOf("</div></div>", html.indexOf('data-testid="pending-review-notice"')));
    for (const cls of ["w-full", "text-start", "min-w-0", "break-words", "shrink-0"]) expect(notice).toContain(cls);
    expect(notice).not.toMatch(/\b(text-left|text-right|ml-|mr-|pl-|pr-)/); // start/end only, so Urdu (RTL) mirrors correctly
  });

  it("the copy-code part is untouched", async () => {
    // same handlers and markup as before
    for (const part of [
      "const handleCopy = async () =>",
      "navigator.clipboard.writeText(code)",
      'document.execCommand("copy")',
      "onClick={handleCopy}",
      "onClick={handleTrack}",
      'className="block select-all break-all font-mono',
      "saveTrackingCode(code)",
    ]) {
      expect(source).toContain(part.replace('className="block', 'className="block'));
    }
    const html = await render("/en/report");
    expect(html).toContain(en.report.copyCode);
    expect(html).toContain(en.report.trackThis);
    expect(html).toContain(en.report.codeTip);
    expect(html).toContain(en.report.reportAnother);
  });

  it("the feed rule itself is not changed: new reports are still saved as pending_review", () => {
    const api = readFileSync(path.join(process.cwd(), "src/app/api/complaints/route.ts"), "utf8");
    expect(api).toContain('status: "pending_review"');
    const data = readFileSync(path.join(process.cwd(), "src/app/_lib/data.ts"), "utf8");
    const list = data.slice(data.indexOf("export const PUBLIC_STATUSES"), data.indexOf("];", data.indexOf("export const PUBLIC_STATUSES")));
    expect(list).not.toContain("pending_review");
    expect(list).toContain('"published"');
  });
});
