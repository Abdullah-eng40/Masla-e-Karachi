import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { chromium, defineConfig, devices } from "@playwright/test";

// Browser smoke tests (tests/e2e). They only visit pages that work WITHOUT Supabase
// (static pages, or pages that show the ServiceUnavailable box), so no database,
// Turnstile or real secrets are needed. Vitest only runs tests/unit, so the two never mix.

const PORT = Number(process.env.E2E_PORT ?? 3000);
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Normally Playwright uses the Chromium it downloaded itself (`npx playwright install chromium`).
 * Where that download is not allowed (some sandboxes), fall back to a Chromium that is already
 * installed: PW_CHROMIUM_PATH, or a chromium-* folder inside PLAYWRIGHT_BROWSERS_PATH or /opt/pw-browsers.
 * Returns undefined when Playwright's own browser exists, so nothing changes on a normal computer or in CI.
 */
function fallbackChromium(): string | undefined {
  const fromEnv = process.env.PW_CHROMIUM_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  try {
    if (existsSync(chromium.executablePath())) return undefined;
  } catch {
    // executablePath() can throw when no browser is installed: keep looking below.
  }

  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, "/opt/pw-browsers"].filter((r): r is string => !!r && existsSync(r));
  for (const root of roots) {
    const folders = readdirSync(root)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort()
      .reverse();
    for (const folder of folders) {
      for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const candidate = path.join(root, folder, sub);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

const executablePath = fallbackChromium();
const launchOptions = executablePath ? { executablePath } : {};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions } },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: BASE_URL,
    // Building takes a while. A server you started yourself is reused when not running in CI.
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      // Fake values: the build and the server never need real secrets for these tests.
      TRACKING_CODE_SECRET: "e2e-only-secret-0123456789abcdef",
      NEXT_PUBLIC_SITE_URL: BASE_URL,
      PORT: String(PORT),
    },
  },
});
