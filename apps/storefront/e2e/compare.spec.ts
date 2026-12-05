import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { api } from "./support/payload-rest";
import { adminToken, base } from "./support/server";

const en = catalogs.en;
const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const banner = (page: Page) => page.locator('[data-slot="cookie-consent"]');
const tray = (page: Page) => page.locator('[data-slot="compare-tray"]');
const toggles = (page: Page) => page.locator('[data-slot="compare-toggle-button"]');
const popup = (page: Page) => page.locator('body > [data-slot="promo-popup"]');

/** Collects visible interactive controls inside a bar and confirms none is covered by the other bar. */
async function expectControlsClearAndTabbable(page: Page, bar: Locator, label: string) {
  const controls = bar.locator("a[href]:visible, button:visible:not([disabled])");
  const total = await controls.count();
  expect(total, `${label} controls`).toBeGreaterThan(0);

  for (let i = 0; i < total; i += 1) {
    const control = controls.nth(i);
    await control.focus();
    await expect(control, `${label} control ${i} focusable`).toBeFocused();
    const box = await control.boundingBox();
    expect(box, `${label} control ${i} box`).not.toBeNull();
    const clear = await control.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return top !== null && el.contains(top);
    });
    expect(clear, `${label} control ${i} unobstructed`).toBe(true);
  }
}

/** Verifies footer's last visible link is reachable and above the top-most fixed bottom bar. */
async function expectFooterLinkUnobscured(page: Page, upperBar: Locator) {
  const footerLink = page.locator("footer a:visible").last();
  await footerLink.focus();
  await expect(footerLink).toBeFocused();
  const [footerBox, upperBox] = await Promise.all([
    footerLink.boundingBox(),
    upperBar.boundingBox(),
  ]);
  expect(footerBox).not.toBeNull();
  expect(upperBox).not.toBeNull();
  expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(upperBox!.y + 2);
}

/** Adds unpressed products across listing pages (`/us/store`, `/us/store/page/2`, ...) until `targetCount` or catalog exhausted. */
async function addMoreAcrossListingPages(page: Page, targetCount: number) {
  const pages = ["/us/store", "/us/store/page/2", "/us/store/page/3"];
  for (const path of pages) {
    const res = await page.goto(path);
    if (res && res.status() >= 400) break;
    await expect(toggles(page).first()).toBeVisible();
    const n = await toggles(page).count();
    for (let i = 0; i < n; i += 1) {
      const btn = toggles(page).nth(i);
      const pressed = await btn.getAttribute("aria-pressed");
      if (pressed === "false") {
        await btn.click();
        const current = await tray(page)
          .locator('[data-slot="compare-tray-items"] > li > a')
          .count();
        if (current >= targetCount) return true;
      }
    }
  }
  return false;
}

test.describe("shopper product comparison (M8 T123)", () => {
  test("add 3 with cookie banner open, Tab non-obscured, compare page order, remove & reload, per-market, and 4/5 cap", async ({
    page,
  }) => {
    await page.goto("/us/store");
    await expect(banner(page)).toBeVisible();
    await expect(toggles(page).first()).toBeVisible();

    const count = await toggles(page).count();
    expect(count).toBeGreaterThanOrEqual(3);

    // Add 3 items while the cookie banner is open, recording titles in selection order.
    const chosenTitles: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const card = page.locator('[data-slot="product-card"]').nth(i);
      const title = ((await card.locator("h2, h3").first().textContent()) ?? "").trim();
      if (title !== "") chosenTitles.push(title);
      await card.locator('[data-slot="compare-toggle-button"]').click();
    }
    expect(chosenTitles).toHaveLength(3);
    await expect(tray(page)).toBeVisible();

    // Cookie banner sits at bottom (order 0); CompareTray sits directly above it with zero overlap.
    const bannerBox = await banner(page).boundingBox();
    const trayBox = await tray(page).boundingBox();
    expect(bannerBox).not.toBeNull();
    expect(trayBox).not.toBeNull();
    expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(bannerBox!.y + 2);

    // Every control of both bars and the page's last link are focusable and unobstructed (WCAG 2.4.11).
    await expectControlsClearAndTabbable(page, banner(page), "cookie-consent");
    await expectControlsClearAndTabbable(page, tray(page), "compare-tray");
    await expectFooterLinkUnobscured(page, tray(page));

    // Navigate to Compare page via tray button and verify product order + axe.
    await page.locator('[data-slot="compare-tray-compare"]').click();
    await expect(page).toHaveURL(/\/us\/compare\?ids=/);
    await expect(page.locator('[data-slot="comparison-table"]')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    const colHeaders = page.locator('[data-slot="comparison-table"] thead th');
    await expect(colHeaders).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(colHeaders.nth(i)).toContainText(chosenTitles[i]!);
    }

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

    // Return to /us/store (+ /page/2 under STOREFRONT_LISTING_PAGE_SIZE=3) and verify 4th + 5th cap.
    const reachedFour = await addMoreAcrossListingPages(page, 4);
    expect(reachedFour, "catalog has >= 4 products to test compare limit").toBe(true);
    await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(4);

    // Find an unpressed 5th product across listing pages and verify full-list refusal + live message.
    let testedFifth = false;
    for (const path of ["/us/store", "/us/store/page/2", "/us/store/page/3"]) {
      const res = await page.goto(path);
      if (res && res.status() >= 400) break;
      await expect(toggles(page).first()).toBeVisible();
      const n = await toggles(page).count();
      for (let i = 0; i < n; i += 1) {
        const fifth = toggles(page).nth(i);
        if ((await fifth.getAttribute("aria-pressed")) === "false") {
          await fifth.click();
          expect(await fifth.getAttribute("aria-pressed")).toBe("false");
          await expect(fifth.locator("..").locator('[role="status"]')).toContainText("4");
          await expect(tray(page).locator('[data-slot="compare-tray-items"] > li > a')).toHaveCount(
            4,
          );
          testedFifth = true;
          break;
        }
      }
      if (testedFifth) break;
    }
    expect(testedFifth, "catalog has >= 5 products to test 5th item refusal").toBe(true);
  });

  test("short viewport (640x360) in /de keeps both bars inside window, Compare visible, footer reachable, and popup waiting until banner answered", async ({
    page,
  }) => {
    const stamp = Date.now().toString(36);
    const token = await adminToken();
    const enSlug = `e2e-compare-popup-${stamp}`;
    const deSlug = `e2e-compare-popup-de-${stamp}`;
    const created = await api<{ doc: { id: number } }>(token, "POST", "/api/pages?locale=en", {
      title: `Compare Popup ${stamp}`,
      slug: enSlug,
      layout: [
        {
          blockType: "promoBanner",
          variant: "popup",
          heading: `Compare Offer ${stamp}`,
          code: "COMP10",
        },
      ],
      _status: "published",
    });

    try {
      const saved = await api<{ layout: Record<string, unknown>[] }>(
        token,
        "GET",
        `/api/pages/${created.doc.id}?locale=en&depth=0`,
      );
      await api(token, "PATCH", `/api/pages/${created.doc.id}?locale=de`, {
        title: `Vergleich Angebot ${stamp}`,
        slug: deSlug,
        layout: saved.layout.map((block) => ({
          ...block,
          heading: `Vergleich Angebot ${stamp}`,
        })),
        _status: "published",
      });

      await page.setViewportSize({ width: 640, height: 360 });
      await page.goto("/de/store");
      await expect(banner(page)).toBeVisible();
      await expect(toggles(page).first()).toBeVisible();

      for (let i = 0; i < 3; i += 1) {
        await toggles(page).nth(i).click();
      }
      await expect(tray(page)).toBeVisible();

      const [bannerBox, trayBox, compareBtnBox] = await Promise.all([
        banner(page).boundingBox(),
        tray(page).boundingBox(),
        page.locator('[data-slot="compare-tray-compare"]').boundingBox(),
      ]);
      expect(bannerBox).not.toBeNull();
      expect(trayBox).not.toBeNull();
      expect(compareBtnBox).not.toBeNull();
      expect(trayBox!.y).toBeGreaterThanOrEqual(0);
      expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(bannerBox!.y + 2);
      expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(360);
      expect(compareBtnBox!.y + compareBtnBox!.height).toBeLessThanOrEqual(360);
      await expectFooterLinkUnobscured(page, tray(page));

      // Navigate to the German popup page with the 3 compare items + open cookie banner at 640x360.
      await page.goto(`/de/e2e-cms/${deSlug}`);
      await expect(banner(page)).toBeVisible();
      await expect(tray(page)).toBeVisible();
      await page.waitForTimeout(400);
      await expect(popup(page)).toHaveCount(0);

      // Answer cookie banner: if tray alone still exceeds 30% (108px) at 360px height, popup waits until tray closes.
      await page.locator('[data-slot="cookie-consent-accept"]').click();
      await expect(banner(page)).toHaveCount(0);
      await expect(tray(page)).toBeVisible();
      const trayAfterBanner = await tray(page).boundingBox();
      if (trayAfterBanner && trayAfterBanner.height > 0.3 * 360) {
        await expect(popup(page)).toHaveCount(0);
        await page.locator('[data-slot="compare-tray-clear"]').click();
        await expect(tray(page)).toHaveCount(0);
      }
      await expect(popup(page)).toBeVisible();

      // Open a German product detail page and verify BuyBox actions slot renders CompareToggle.
      await page.goto("/de/store");
      await page.locator('[data-slot="product-card"] a').first().click();
      await expect(
        page.locator('[data-slot="buy-box-actions"] [data-slot="compare-toggle-button"]'),
      ).toBeVisible();
    } finally {
      await api(token, "DELETE", `/api/pages/${created.doc.id}`).catch(() => undefined);
    }
  });

  test("without scripts omits toggles and works on /compare?ids=a,b (server table and remove link)", async ({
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
      await page.goto("/us/store");
      await expect(page.locator('[data-slot="compare-toggle-button"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="compare-tray"]')).toHaveCount(0);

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
      const features = (published?.features as Record<string, unknown> | undefined) ?? {};
      await publishGlobal(token, "site-settings", {
        features: { ...features, compare: true },
      });
      await expect
        .poll(async () => (await fetch(`${base()}/us/compare`)).status, {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toBe(200);
      await expect
        .poll(async () => (await fetch(`${base()}/us/store`)).text(), {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toContain("comparePath");
    }
  });

  test("returns 404 on /compare and omits toggles and tray when features.compare is false", async ({
    page,
  }) => {
    const features = (published?.features as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "site-settings", {
      features: { ...features, compare: false },
    });

    await expect
      .poll(async () => (await page.request.get("/us/compare")).status(), {
        timeout: 60_000,
        intervals: [1_000],
      })
      .toBe(404);

    const response = await page.goto("/us/compare");
    expect(response?.status()).toBe(404);

    await expect
      .poll(
        async () => {
          const res = await page.request.get("/us/store");
          if (res.status() !== 200) return true;
          return (await res.text()).includes("comparePath");
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(false);

    await page.goto("/us/store");
    await expect(page.locator('[data-slot="compare-toggle-button"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="compare-tray"]')).toHaveCount(0);
  });
});
