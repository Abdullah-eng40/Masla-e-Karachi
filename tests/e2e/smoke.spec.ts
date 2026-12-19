import { expect, test, type Page } from "@playwright/test";

/**
 * Smoke tests: the public site renders in English and Urdu without Supabase.
 * Rules: never submit a report and never depend on real data, Turnstile or secrets.
 */

/**
 * Returns the part of the page that holds the menu links: the header on desktop, or the
 * drawer (opened first) on mobile. Searching only inside it avoids matching links elsewhere on the page.
 */
async function openMenu(page: Page) {
  const header = page.locator("header");
  if (await header.locator("nav").first().isVisible()) return header;
  await page.getByRole("button", { name: "Open menu" }).click();
  return page.getByRole("dialog", { name: "Menu" });
}

/** The footer switcher exists on every screen size (the header one is desktop-only). */
function footerLanguageSwitcher(page: Page) {
  return page.locator("footer").getByRole("group", { name: "Language / زبان" });
}

test.describe("language and direction", () => {
  test("/ redirects to /en for an English browser", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/en\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("/en is left-to-right", async ({ page }) => {
    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("/ur is right-to-left with lang=ur", async ({ page }) => {
    await page.goto("/ur");
    await expect(page.locator("html")).toHaveAttribute("lang", "ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("main#main-content")).toBeVisible();
  });

  test.describe("Urdu browser", () => {
    test.use({ locale: "ur-PK" });

    test("/ redirects to /ur", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/ur\/?$/);
    });
  });

  test("language switch keeps the same page", async ({ page }) => {
    await page.goto("/en/about");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    await footerLanguageSwitcher(page).getByRole("button", { name: "اردو" }).click();
    await expect(page).toHaveURL(/\/ur\/about$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    await footerLanguageSwitcher(page).getByRole("button", { name: "EN" }).click();
    await expect(page).toHaveURL(/\/en\/about$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });
});

test.describe("navigation", () => {
  const links = [
    { name: "Feed", path: "/en/feed" },
    { name: "Live Map", path: "/en/map" },
    { name: "Track", path: "/en/track" },
    { name: "Rankings", path: "/en/rankings" },
  ];

  for (const { name, path } of links) {
    test(`navbar link "${name}" opens ${path}`, async ({ page }) => {
      await page.goto("/en");
      const menu = await openMenu(page);
      await menu.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator("main#main-content")).toBeVisible();
    });
  }

  test("Report a Problem button opens /en/report", async ({ page }) => {
    await page.goto("/en");
    const menu = await openMenu(page);
    await menu.getByRole("link", { name: "Report a Problem" }).click();
    await expect(page).toHaveURL(/\/en\/report$/);
  });

  test("Urdu navbar links stay inside /ur", async ({ page }) => {
    await page.goto("/ur");
    const desktopNav = page.locator("header nav").first();
    if (!(await desktopNav.isVisible())) {
      await page.getByRole("button", { name: "مینو کھولیں" }).click();
      await page.getByRole("dialog", { name: "مینو" }).getByRole("link", { name: "فیڈ" }).click();
    } else {
      await desktopNav.getByRole("link", { name: "فیڈ" }).click();
    }
    await expect(page).toHaveURL(/\/ur\/feed$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});

test.describe("404", () => {
  test("unknown page under a language gives a real 404 inside the site frame", async ({ page }) => {
    const response = await page.goto("/en/no-such-page-xyz");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("404", { exact: true })).toBeVisible();
    await expect(page.locator("header")).toBeVisible();
  });

  test("unknown page without a language is redirected, then gives 404", async ({ page }) => {
    const response = await page.goto("/no-such-page-xyz");
    await expect(page).toHaveURL(/\/en\/no-such-page-xyz$/);
    expect(response?.status()).toBe(404);
  });
});

test.describe("search engine files", () => {
  test("/robots.txt responds and hides private paths", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).toContain("User-Agent: *");
    expect(body).toContain("Disallow: /api/");
    expect(body).toContain("Disallow: /en/admin");
    expect(body).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);
  });

  test("/sitemap.xml responds with XML that lists both languages", async ({ request }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("xml");
    const body = await response.text();
    expect(body).toContain("<urlset");
    expect(body).toContain("/en/feed");
    expect(body).toContain("/ur/feed");
  });
});

test.describe("security headers", () => {
  test("pages send CSP, X-Frame-Options and nosniff", async ({ request }) => {
    const response = await request.get("/en");
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBeTruthy();
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});

test.describe("home page health", () => {
  test("no console errors or uncaught exceptions on /en", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`exception: ${error.message}`));

    await page.goto("/en");
    await expect(page.locator("main#main-content")).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect(problems).toEqual([]);
  });
});

test.describe("home hero fit", () => {
  const viewports = [
    { width: 1366, height: 643 },
    { width: 1280, height: 600 },
    { width: 1536, height: 730 },
    { width: 1920, height: 940 },
    { width: 390, height: 664 },
    { width: 360, height: 640 },
  ];

  for (const lang of ["en", "ur"]) {
    for (const { width, height } of viewports) {
      test(`/${lang} Report and Track buttons are visible without scrolling at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        // Reduce motion: the fade-up animation is skipped, so the boxes are already in their final place.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(`/${lang}`);

        const hero = page.locator("main section").first();
        for (const target of ["report", "track"]) {
          const button = hero.locator(`a[href="/${lang}/${target}"]`).first();
          await expect(button).toBeVisible();
          const box = await button.boundingBox();
          expect(box).not.toBeNull();
          expect(box!.y + box!.height).toBeLessThanOrEqual(height);
        }

        // No sideways scrollbar (RTL and small phones included).
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
});

test.describe("track page idle box", () => {
  const titles: Record<string, string> = { en: "Your report status will appear here" };

  for (const lang of ["en", "ur"]) {
    test(`/${lang}/track shows the idle status box and the three stages`, async ({ page }) => {
      await page.goto(`/${lang}/track`);
      // The box has a dashed border and holds the title, the body and the three stage labels.
      const box = page.locator("main div.border-dashed").first();
      await expect(box).toBeVisible();
      if (titles[lang]) await expect(box.getByText(titles[lang])).toBeVisible();
      const size = await box.boundingBox();
      expect(size).not.toBeNull();
      expect(size!.height).toBeGreaterThan(150);

      // With reduce-motion the finished static box is shown: nothing is hidden and nothing overflows sideways.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(box).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("partner logo", () => {
  for (const lang of ["en", "ur"]) {
    test(`/${lang} footer logo has no light background (transparent wrapper and image)`, async ({ page }) => {
      await page.goto(`/${lang}`);
      const logo = page.locator("footer img[src*='bano-qabil']").first();
      await logo.scrollIntoViewIfNeeded();
      await expect(logo).toBeVisible();

      // The image itself and every wrapper up to the footer must have no background colour or image.
      const backgrounds = await logo.evaluate((img) => {
        const found: { tag: string; color: string; image: string }[] = [];
        let node: HTMLElement | null = img as HTMLElement;
        while (node && node.tagName.toLowerCase() !== "footer") {
          const style = getComputedStyle(node);
          found.push({ tag: node.tagName.toLowerCase(), color: style.backgroundColor, image: style.backgroundImage });
          node = node.parentElement;
          // Only the logo's own wrapper chain matters: stop at the first block that holds more than the logo.
          if (node && node.children.length > 1) break;
        }
        return found;
      });
      expect(backgrounds.length).toBeGreaterThan(0);
      for (const b of backgrounds) {
        expect(b.color, `<${b.tag}> background colour`).toBe("rgba(0, 0, 0, 0)");
        expect(b.image, `<${b.tag}> background image`).toBe("none");
      }
    });
  }
});

test.describe("home partner strip", () => {
  test("/en Mobile App card is visible at 360px, links to /en/app and the page has no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/en");
    const link = page.locator("section[aria-label] a[href='/en/app']").last();
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/en/app");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
