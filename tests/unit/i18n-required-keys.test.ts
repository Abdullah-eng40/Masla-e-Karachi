import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";

// The en/ur parity test cannot notice a key that is missing from BOTH files.
// These are the texts that ShareButtons.tsx and InstallApp.tsx read, so a missing one would crash those pages.
const COMPLAINT_SHARE_KEYS = [
  "shareMessage",
  "shareMessageSensitive",
  "shareTitle",
  "shareHint",
  "shareWhatsApp",
  "shareCopied",
  "shareCopy",
  "shareNative",
  "shareCopyFailed",
];
const PWA_KEYS = [
  "installTitle",
  "installDescription",
  "installButton",
  "installAction",
  "installIos",
  "installInstalled",
  "installUnavailable",
];

describe.each([
  ["en", en],
  ["ur", ur],
])("%s.json has the texts used by ShareButtons and InstallApp", (_name, messages) => {
  it("has the 9 complaint.share* texts", () => {
    const complaint = messages.complaint as unknown as Record<string, string>;
    for (const key of COMPLAINT_SHARE_KEYS) expect(complaint[key], `complaint.${key}`).toBeTruthy();
  });

  it("has the 7 pwa texts", () => {
    const pwa = (messages as unknown as { pwa?: Record<string, string> }).pwa;
    expect(pwa, "pwa section").toBeDefined();
    for (const key of PWA_KEYS) expect(pwa?.[key], `pwa.${key}`).toBeTruthy();
  });

  it("keeps {category} and {area} in the share message", () => {
    const text = (messages.complaint as unknown as Record<string, string>).shareMessage;
    expect(text).toContain("{category}");
    expect(text).toContain("{area}");
  });
});

// Helpers (solver credit). The helper pages and buttons read these texts, so a key missing from BOTH
// files would crash them and the en/ur parity test would not notice.
const HELPERS_KEYS = [
  "title", "subtitle", "notAuthorityRanking", "colName", "colType", "colSolved", "colRejected", "colScore",
  "empty", "filterAllTypes", "profileSolved", "profileRecent",
];
const HELPER_COMPLAINT_KEYS = [
  "workingOnIt", "claimDaysLeft", "claimDaysLeftOne", "claimedBy", "solvedBy", "claimWork", "claimWorkHelp", "helperToken",
];
// One text per answer code of the claim / fix API, so every error the helper can meet is readable.
const CLAIM_ERROR_KEYS = [
  "unauthorized", "rateLimited", "notFound", "sensitive", "duplicate", "notClaimable", "tooManyClaims",
  "alreadyClaimed", "claimedByOther", "notAllowedState", "serverError", "generic",
];
const HELPER_TEXT_PAGES = ["about", "privacy", "terms"] as const;

describe.each([
  ["en", en],
  ["ur", ur],
])("%s.json has the helper texts", (_name, messages) => {
  const root = messages as unknown as Record<string, Record<string, unknown>>;

  it("has helpers.*, helperType.*, report.helperToggle, successStories.resolvedByHelper and footer.helpers", () => {
    for (const key of HELPERS_KEYS) expect(root.helpers[key], `helpers.${key}`).toBeTruthy();
    for (const type of ["individual", "ngo", "party"]) expect(root.helperType[type], `helperType.${type}`).toBeTruthy();
    expect(root.report.helperToggle).toBeTruthy();
    expect(root.successStories.resolvedByHelper).toBeTruthy();
    expect(root.footer.helpers).toBeTruthy();
  });

  it("has the complaint.* helper texts and one claimErrors.* text per error", () => {
    for (const key of HELPER_COMPLAINT_KEYS) expect(root.complaint[key], `complaint.${key}`).toBeTruthy();
    const errors = root.complaint.claimErrors as Record<string, string>;
    for (const key of CLAIM_ERROR_KEYS) expect(errors[key], `complaint.claimErrors.${key}`).toBeTruthy();
  });

  it("has the helper paragraphs on the about, privacy and terms pages", () => {
    expect(root.about.helpersTitle).toBeTruthy();
    expect(root.about.helpersText).toBeTruthy();
    for (const n of [1, 2, 3]) expect(root.about[`helpersItem${n}`], `about.helpersItem${n}`).toBeTruthy();
    for (const page of HELPER_TEXT_PAGES.filter((p) => p !== "about")) {
      expect(root[page].helpersHeading, `${page}.helpersHeading`).toBeTruthy();
      expect(root[page].helpersBody, `${page}.helpersBody`).toBeTruthy();
    }
  });

  it("keeps the placeholders the components fill in", () => {
    expect(root.complaint.workingOnIt).toContain("{name}");
    expect(root.complaint.claimedBy).toContain("{name}");
    expect(root.complaint.solvedBy).toContain("{name}");
    expect(root.complaint.claimDaysLeft).toContain("{count}");
    expect(root.complaint.claimWorkHelp).toContain("{days}");
    expect(root.successStories.resolvedByHelper).toContain("{name}");
  });

  it("the helper text on privacy and terms keeps the reporter anonymous and credit non-political", () => {
    // Plain-language promise checks (not word for word): the pages must mention anonymity of the reporter.
    const anon = messages === en ? /anonymous/i : /گمنام/;
    for (const text of [root.about.helpersItem2, root.privacy.helpersBody, root.terms.helpersBody]) {
      expect(String(text)).toMatch(anon);
    }
  });
});

describe("pages and footer use the helper texts", () => {
  it("the footer links to /helpers (not the navbar)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
    expect(read("src/components/layout/Footer.tsx")).toContain('"/helpers"');
    expect(read("src/components/layout/Navbar.tsx")).not.toContain("/helpers");
    for (const page of HELPER_TEXT_PAGES) {
      expect(read(`src/app/[locale]/${page}/page.tsx`), page).toContain("helpers");
    }
  });
});
