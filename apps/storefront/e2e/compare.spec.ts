import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { adminToken, settled } from "./support/server";

const en = catalogs.en;
const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const banner = (page: Page) => page.locator('[data-slot="cookie-consent"]');
const tray = (page: Page) => page.locator('[data-slot="compare-tray"]');
const toggles = (page: Page) => page.locator('[data-slot="compare-toggle-button"]');

test.describe("shopper product comparison (M8 T123)", () => {
  test("add 3 with cookie banner open, Tab non-obscured, compare page order, remove & reload, per-market, and 4/5 cap", async ({
    page,
  }) => {
    await page.goto("/us/store");
    await expect(banner(page)).toBeVisible();
    await expect(toggles(page).first()).toBeVisible();

    const count = await toggles(page).count();
    expect(count).toBeGreaterThanOrEqual(3);

    // Add 3 items while the cookie banner is open.
    for (let i = 0; i < 3; i += 1) {
      await toggles(page).nth(i).click();
    }
    await expect(tray(page)).toBeVisible();

    // Cookie banner sits at bottom (order 0); CompareTray sits directly above it with zero overlap.
    const bannerBox = await banner(page).boundingBox();
    const trayBox = await tray(page).boundingBox();
    expect(bannerBox).not.toBeNull();
    expect(trayBox).not.toBeNull();
    expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(bannerBox!.y + 2);

    // WCAG 2.4.11: footer controls scrolled/focused into view are not obscured behind tray+banner.
    const footerLink = page.locator("footer a").last();
    await footerLink.focus();
    const footerBox = await footerLink.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(trayBox!.y + 2);

    // Navigate to Compare page via tray button and verify product order + axe.
    await page.locator('[data-slot="compare-tray-compare"]').click();
    await expect(page).toHaveURL(/\/us\/compare\?ids=/);
    await expect(page.locator('[data-slot="comparison-table"]')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    const colHeaders = page.locator('[data-slot="comparison-table"] thead th');
    await expect(colHeaders).toHaveCount(3);

    const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect(axe.violations).toEqual([]);

    // Remove one on /compare; remaining two stay.
    await page.locator('[data-slot="compare-remove"]').first().click();
    await expect(colHeaders).toHaveCount(2);

    // Back to /us/store: tray shows 2 items, remove one on tray, reload -> 1 survives.
    await page.goto("/us/store");
    await expect(tray(page)).toBeVisible();
    await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(2);

    await tray(page).locator('[data-slot="compare-tray-items"] button').first().click();
    await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(1);

    await page.reload();
    await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(1);

    // Per-market isolation: default market `/` does not share `/us` compare items.
    await page.goto("/store");
    await expect(toggles(page).first()).toBeVisible();
    await expect(tray(page)).toHaveCount(0);

    // Return to /us/store and test 4th + 5th full cap if catalog has >= 5 products.
    await page.goto("/us/store");
    const usCount = await toggles(page).count();
    if (usCount >= 5) {
      for (let i = 0; i < 5; i += 1) {
        const btn = toggles(page).nth(i);
        if ((await btn.getAttribute("aria-pressed")) === "false") {
          await btn.click();
        }
      }
      await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(4);
      const fifth = toggles(page).nth(4);
      expect(await fifth.getAttribute("aria-pressed")).toBe("false");
      await expect(fifth.locator("..").locator('[role="status"]')).toContainText("4");
    }
  });

  test("short viewport (640x360) keeps tray actions reachable above cookie banner and PDP BuyBox shows compare button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto("/us/store");
    await expect(banner(page)).toBeVisible();
    await expect(toggles(page).first()).toBeVisible();

    await toggles(page).nth(0).click();
    await toggles(page).nth(1).click();
    await expect(tray(page)).toBeVisible();

    const actionsBox = await page.locator('[data-slot="compare-tray-actions"]').boundingBox();
    expect(actionsBox).not.toBeNull();
    expect(actionsBox!.y + actionsBox!.height).toBeLessThanOrEqual(360);

    // Answer cookie banner -> tray remains visible cleanly.
    await page.locator('[data-slot="cookie-consent-accept"]').click();
    await expect(banner(page)).toHaveCount(0);
    await expect(tray(page)).toBeVisible();

    // Open a product detail page and verify BuyBox actions slot renders CompareToggle.
    await page.locator('[data-slot="product-card"] a').first().click();
    await expect(
      page.locator('[data-slot="buy-box-actions"] [data-slot="compare-toggle-button"]'),
    ).toBeVisible();
  });

  test("works on /compare?ids=a,b with JavaScript disabled (server table, cart form, and remove link)", async ({
    browser,
  }) => {
    const jsPage = await browser.newPage();
    await jsPage.goto("/us/store");
    await jsPage.locator('[data-slot="compare-toggle-button"]').nth(0).click();
    await jsPage.locator('[data-slot="compare-toggle-button"]').nth(1).click();
    const href = await jsPage.locator('[data-slot="compare-tray-compare"]').getAttribute("href");
    await jsPage.close();
    expect(href).toMatch(/\/us\/compare\?ids=/);

    const noJsContext = await browser.newContext({ javaScriptEnabled: false });
    const page = await noJsContext.newPage();
    try {
      await page.goto(href!);
      await expect(page.locator('[data-slot="comparison-table"]')).toBeVisible();
      await expect(page.locator('[data-slot="comparison-table"] thead th')).toHaveCount(2);

      // Remove one link navigates cleanly without JS to the empty state (1 item left).
      await page.locator('[data-slot="compare-remove"]').first().click();
      await expect(page.locator('[data-slot="compare-empty-action"]')).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        en.templates.compare.empty.title,
      );
    } finally {
      await noJsContext.close();
    }
  });
});

test.describe("features.compare off (M8 T123)", () => {
  test.describe.configure({ mode: "serial" });
  let token = "";
  let published: GlobalData | undefined;

  test.beforeAll(async () => {
    token = await adminToken();
    published = await snapshotGlobal(token, "site-settings");
  });

  test.afterAll(async () => {
    if (published !== undefined) {
      await publishGlobal(token, "site-settings", published, "all");
      await settled("/us/store");
    }
  });

  test("returns 404 on /compare and omits toggles and tray when features.compare is false", async ({
    page,
  }) => {
    const features = (published?.features as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "site-settings", {
      ...published,
      features: { ...features, compare: false },
    });
    await settled("/us/store");

    const response = await page.goto("/us/compare");
    expect(response?.status()).toBe(404);

    await page.goto("/us/store");
    await expect(page.locator('[data-slot="compare-toggle"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="compare-tray"]')).toHaveCount(0);
  });
});
