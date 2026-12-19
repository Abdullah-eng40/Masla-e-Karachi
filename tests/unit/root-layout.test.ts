import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const APP_DIR = join(process.cwd(), "src", "app");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("root layout", () => {
  it("has no src/app/layout.tsx (the [locale] layout is the only root)", () => {
    expect(existsSync(join(APP_DIR, "layout.tsx"))).toBe(false);
  });

  it("has no src/app/page.tsx (proxy.ts redirects / to /en or /ur)", () => {
    expect(existsSync(join(APP_DIR, "page.tsx"))).toBe(false);
  });

  it("only [locale]/layout.tsx and global-error.tsx write an <html> tag", () => {
    const withHtml = walk(APP_DIR)
      .filter((file) => /\.tsx$/.test(file))
      .filter((file) => /^\s*<html[\s>]/m.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(APP_DIR.length + 1).replaceAll("\\", "/"))
      .sort();
    expect(withHtml).toEqual(["[locale]/layout.tsx", "global-error.tsx"]);
  });

  it("sets lang and dir from the locale in the root layout", () => {
    const source = readFileSync(join(APP_DIR, "[locale]", "layout.tsx"), "utf8");
    expect(source).toContain("lang={locale}");
    expect(source).toContain('dir={locale === "ur" ? "rtl" : "ltr"}');
  });
});
