import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { appEnv } from "./support/app-env";
import { focusIndicator } from "./support/focus-ring";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { medusaUrl } from "./support/medusa-admin";
import { add, HANDLE, variantPath } from "./support/purchase";
import { localPart } from "./support/remote";
import { adminToken, base, freshWithinTwo, settled } from "./support/server";
import { finishAnimations, settle } from "./support/settle";
import { expect, test } from "./support/third-party";

// Multi-state, reflow, forced-colors, focus-contrast and non-occlusion accessibility checks (G2, G3):
// closes the five blind spots a static desktop route sweep cannot cover:
//   1. 320 x 256 CSS px reflow (WCAG 1.4.10) & 200% text-size scaling (WCAG 1.4.4);
//   2. forced-colors: active outlines (WCAG 2.4.7 / 1.4.11) & focus ring contrast >= 3.0:1 across
//      default (#ffffff), muted (#f5f5f5), and inverse surfaces;
//   3. WCAG 2.2 AA axe on open interactive overlays (SearchOverlay, CartDrawer, QuickViewDialog,
//      CookieConsentDialog) and an invalid submitted Auth form with focused FormErrorSummary;
//   4. Shift+Tab upward navigation under a sticky header (WCAG 2.4.11);
//   5. Mobile 375 x 667 PDP fixed bottom-stack non-occlusion (CookieConsent, MobileStickyATC,
//      CompareTray) (WCAG 2.4.11).

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Two product ids for checking `/compare?ids=...` with a populated comparison table. */
async function compareProductIds(): Promise<string[]> {
  const response = await fetch(`${medusaUrl()}/store/products?limit=2&fields=id`, {
    headers: {
      "x-publishable-api-key": appEnv("storefront", "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY"),
    },
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { products?: { id: string }[] };
  return (data.products ?? []).map((product) => product.id).slice(0, 2);
}

/** Runs WCAG 2.2 AA axe on `page` after settling finite animations and formats any violations. */
async function axeViolations(page: Page, label: string): Promise<string[]> {
  await finishAnimations(page);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return violations.map(
    (violation) =>
      `${label}: ${violation.id}: ${violation.help} at ${violation.nodes
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
}

/**
 * Focuses `target` with keyboard modality active so `:focus-visible` rules apply in Chromium
 * (calling `.focus()` after a pointer action or without a prior keyboard event does not trigger
 * `:focus-visible` on links and buttons).
 */
async function focusVisible(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await page.keyboard.press("Shift");
  await target.focus();
  await expect(target).toBeFocused();
}

const holds = async (path: string, text: string) =>
  (await (await fetch(`${base()}${path}`)).text()).includes(text);

test.describe("multi-state, reflow and focus accessibility (G2, G3)", () => {
  test.setTimeout(180_000);

  test("reflows without horizontal overflow at 320x256 (WCAG 1.4.10) and at 200% text scaling (WCAG 1.4.4)", async ({
    page,
  }) => {
    // Populate cart once so /us/cart and /us/checkout/contact render full interactive content.
    await add(page, "/us");
    await page.keyboard.press("Escape");
    const pdpPath = await variantPath(page, "/us");
    const ids = await compareProductIds();
    const comparePath = ids.length >= 2 ? `/us/compare?ids=${ids.join(",")}` : "/us/compare";

    const routes: { name: string; path: string }[] = [
      { name: "Home", path: "/us" },
      { name: "PLP", path: "/us/store" },
      { name: "PDP", path: pdpPath },
      { name: "Cart", path: "/us/cart" },
      { name: "Checkout", path: "/us/checkout/contact" },
      { name: "Compare", path: comparePath },
    ];

    await page.setViewportSize({ width: 320, height: 256 });
    for (const route of routes) {
      await page.goto(route.path);
      await settle(page);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth, `${route.name} (${route.path}) at 320x256`).toBeLessThanOrEqual(320);
    }

    // WCAG 1.4.4: 200% text-size scaling without horizontal overflow at desktop width.
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of routes) {
      await page.goto(route.path);
      await settle(page);
      const metrics = await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
        return {
          scrollWidth: document.documentElement.scrollWidth,
          bodyFontSize: parseFloat(getComputedStyle(document.body).fontSize),
        };
      });
      expect(metrics.bodyFontSize, `${route.name} scaled body font size`).toBeGreaterThanOrEqual(
        24,
      );
      expect(
        metrics.scrollWidth,
        `${route.name} (${route.path}) at 200% text scaling`,
      ).toBeLessThanOrEqual(1280);
    }
  });

  test("focus rings meet >= 3.0:1 across default, muted, and inverse surfaces and restore >= 2px outlines in forced-colors", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/us");
    await settle(page);

    // Dismiss the cookie banner if present so footer controls are uncovered.
    const accept = page.locator('[data-slot="cookie-consent-accept"]');
    if (await accept.isVisible()) await accept.click();

    // Default (#ffffff) surface: header logo / navigation link.
    const defaultControl = page.locator('header [data-slot="header-logo"]:visible').first();
    await focusVisible(page, defaultControl);
    const defaultRing = await focusIndicator(defaultControl);
    expect(
      defaultRing.width,
      `default surface ${JSON.stringify(defaultRing)}`,
    ).toBeGreaterThanOrEqual(2);
    expect(
      defaultRing.ratio,
      `default surface ${JSON.stringify(defaultRing)}`,
    ).toBeGreaterThanOrEqual(3);

    // Muted (#f5f5f5) surface: footer link.
    const mutedControl = page.locator("footer a:visible").first();
    await focusVisible(page, mutedControl);
    const mutedRing = await focusIndicator(mutedControl);
    expect(mutedRing.width, `muted surface ${JSON.stringify(mutedRing)}`).toBeGreaterThanOrEqual(2);
    expect(mutedRing.ratio, `muted surface ${JSON.stringify(mutedRing)}`).toBeGreaterThanOrEqual(3);

    // Inverse surface (AnnouncementBar bg-primary): dismiss or action control when rendered.
    const inverseControl = page
      .locator(
        '[data-slot="announcement-bar"] button:visible, [data-slot="announcement-bar"] a:visible',
      )
      .first();
    if ((await inverseControl.count()) > 0) {
      await focusVisible(page, inverseControl);
      const inverseRing = await focusIndicator(inverseControl);
      expect(
        inverseRing.width,
        `inverse surface ${JSON.stringify(inverseRing)}`,
      ).toBeGreaterThanOrEqual(2);
      expect(
        inverseRing.ratio,
        `inverse surface ${JSON.stringify(inverseRing)}`,
      ).toBeGreaterThanOrEqual(3);
    }

    // Windows High Contrast / forced-colors: active outlines must be visible and >= 2px.
    await page.emulateMedia({ forcedColors: "active" });

    const checkForcedOutline = async (locator: Locator, label: string) => {
      await focusVisible(page, locator);
      const outline = await page.evaluate(() => {
        const el = document.activeElement;
        if (el === null) return { style: "none", width: 0 };
        const computed = getComputedStyle(el);
        return { style: computed.outlineStyle, width: parseFloat(computed.outlineWidth) };
      });
      expect(outline.style, `${label} outlineStyle in forced-colors`).not.toBe("none");
      expect(outline.width, `${label} outlineWidth in forced-colors`).toBeGreaterThanOrEqual(2);
    };

    await checkForcedOutline(page.locator('[data-slot="skip-link"]').first(), "skip link");
    await checkForcedOutline(defaultControl, "header link (a)");
    await checkForcedOutline(
      page.locator('header [data-slot="search-overlay-trigger"]:visible').first(),
      "header search button",
    );

    await page.goto("/us/login");
    await settle(page);
    await checkForcedOutline(
      page.locator('[data-slot="auth-login"] input[name="email"]').first(),
      "login email input",
    );
  });

  test("open interactive overlays and invalid Auth form error summary pass WCAG 2.2 AA axe", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. CookieConsentDialog
    await page.goto("/us/store");
    await settle(page);
    await expect(page.locator('[data-slot="cookie-consent"]')).toBeVisible();
    await page.locator('[data-slot="cookie-consent-choose"]').click();
    await expect(page.locator('[data-slot="cookie-consent-dialog"]')).toBeVisible();
    expect(await axeViolations(page, "CookieConsentDialog")).toEqual([]);
    await page.locator('[data-slot="cookie-consent-dialog-reject"]').click();
    await expect(page.locator('[data-slot="cookie-consent-dialog"]')).toHaveCount(0);

    // 2. SearchOverlay
    await page.locator('[data-slot="search-overlay-trigger"]').click();
    const searchOverlay = page.locator('[data-slot="search-overlay"]');
    await expect(searchOverlay).toBeVisible();
    await searchOverlay.getByRole("combobox").pressSequentially("hoodie");
    await expect(searchOverlay.getByRole("option").first()).toBeVisible();
    expect(await axeViolations(page, "SearchOverlay")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(searchOverlay).toBeHidden();

    // 3. CartDrawer (QuickCart)
    await add(page, "/us");
    await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
    expect(await axeViolations(page, "CartDrawer")).toEqual([]);
    await page.keyboard.press("Escape");

    // 4. QuickViewDialog (requires enabling templates.quickView in local mode, restored in finally)
    if (localPart(test.info(), "publishing templates.quickView for QuickViewDialog axe check")) {
      const token = await adminToken();
      const published = await snapshotGlobal(token, "templates");
      let listingPath = "/us/store";
      for (let n = 1; n <= 8; n += 1) {
        const candidate = n === 1 ? "/us/store" : `/us/store/page/${n}`;
        if (await holds(candidate, `href="/us/products/${HANDLE}"`)) {
          listingPath = candidate;
          break;
        }
      }
      const templatesWith = (changes: GlobalData): GlobalData => ({
        productPage: { variant: "default" },
        listing: { variant: "default", card: "standard" },
        quickView: { variant: "off" },
        cart: { variant: "default", miniCart: "drawer", quickCart: "dropdown" },
        checkout: { variant: "default" },
        receipt: { variant: "default" },
        ...changes,
      });
      try {
        await settled(listingPath);
        await publishGlobal(
          token,
          "templates",
          templatesWith({
            listing: { variant: "default", card: "quick-add" },
            quickView: { variant: "default" },
          }),
        );
        expect(
          await freshWithinTwo(
            () => holds(listingPath, 'data-slot="quick-view-trigger" data-variant="default"'),
            1_500,
          ),
        ).toBeGreaterThan(0);

        await page.goto(listingPath);
        await settle(page);
        await expect(page.locator('[data-slot="listing-island"]')).toBeAttached();
        const trigger = page
          .locator(
            `[data-slot="product-listing-region"] [data-slot="product-card"]:has(a[href$="/products/${HANDLE}"]) [data-slot="quick-view-trigger"]`,
          )
          .first();
        await trigger.click();
        const quickView = page.locator('[data-slot="quick-view"]');
        await expect(quickView).toBeVisible();
        await expect(quickView.locator('[data-slot="buy-box"]')).toBeVisible();
        expect(await axeViolations(page, "QuickViewDialog")).toEqual([]);
        await page.keyboard.press("Escape");
      } finally {
        await settled(listingPath);
        await publishGlobal(token, "templates", published, "all");
        const card = ((published["listing"] ?? {}) as { card?: string }).card ?? "standard";
        await freshWithinTwo(() => holds(listingPath, `data-variant="${card}"`), 1_500);
      }
    }

    // 5. Invalid submitted Auth form: FormErrorSummary receives focus and passes axe.
    await page.goto("/us/login");
    await settle(page);
    const loginForm = page.locator('[data-slot="auth-login"]');
    await loginForm.evaluate((el) => {
      (el as HTMLFormElement).noValidate = true;
    });
    await loginForm.locator('button[type="submit"]').click();
    const summary = page.locator('[data-slot="form-error-summary"]');
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    expect(await axeViolations(page, "Auth invalid FormErrorSummary")).toEqual([]);
  });

  test("Shift+Tab upward navigation does not occlude focused body controls under the sticky header (WCAG 2.4.11)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/us/store");
    await settle(page);

    const accept = page.locator('[data-slot="cookie-consent-accept"]');
    if (await accept.isVisible()) await accept.click();

    const header = page.locator('header[data-slot="header"], [data-slot="header"]').first();
    await expect(header).toBeVisible();

    // Scroll to the bottom and focus the first link in the footer, then Shift+Tab upward through main.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footerLink = page.locator("footer a:visible").first();
    await focusVisible(page, footerLink);

    let checkedInMain = 0;
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press("Shift+Tab");
      const info = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        const main = document.querySelector("main");
        const hdr = document.querySelector('header[data-slot="header"], [data-slot="header"]');
        if (active === null || main === null || hdr === null) return null;
        if (!main.contains(active)) return null;
        const activeRect = active.getBoundingClientRect();
        const headerRect = hdr.getBoundingClientRect();
        if (activeRect.width === 0 || activeRect.height === 0) return null;
        return {
          tag: active.tagName.toLowerCase(),
          text: (active.textContent ?? "").trim().slice(0, 40),
          activeTop: activeRect.top,
          headerTop: headerRect.top,
          headerBottom: headerRect.bottom,
          scrollY: window.scrollY,
        };
      });
      if (info === null) continue;
      // Only assert sticky occlusion while the page is scrolled and the header is pinned at top.
      if (info.scrollY > 0 && info.headerTop <= 1 && info.headerBottom > 0) {
        checkedInMain += 1;
        expect(
          info.activeTop,
          `Shift+Tab step ${step} (<${info.tag}> "${info.text}") occluded by sticky header (top ${info.activeTop} < headerBottom ${info.headerBottom})`,
        ).toBeGreaterThanOrEqual(info.headerBottom - 1);
      }
      if (checkedInMain >= 8) break;
    }
    expect(checkedInMain, "checked focused body controls while scrolled").toBeGreaterThanOrEqual(3);
  });

  test("mobile 375x667 PDP bottom stack has zero overlapping bounding boxes (WCAG 2.4.11)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });

    // Add one product to Compare on the listing so CompareTray is mounted alongside CookieConsent
    // and MobileStickyATC on the PDP.
    await page.goto("/us/store");
    await settle(page);
    const compareToggle = page.locator('[data-slot="compare-toggle-button"]').first();
    if (await compareToggle.isVisible()) {
      await compareToggle.click();
    }

    await page.goto(await variantPath(page, "/us"));
    await settle(page);

    // Scroll well past the BuyBox so MobileStickyATC appears.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const atcBar = page.locator('[data-slot="mobile-sticky-atc"]');
    const consentBar = page.locator('[data-slot="cookie-consent"]');
    const compareBar = page.locator('[data-slot="compare-tray"]');

    await expect(atcBar).toBeVisible();
    await expect(consentBar).toBeVisible();
    await finishAnimations(page);

    const bars: { name: string; y: number; height: number }[] = [];
    for (const [name, locator] of [
      ["cookie-consent", consentBar],
      ["mobile-sticky-atc", atcBar],
      ["compare-tray", compareBar],
    ] as const) {
      if ((await locator.count()) > 0 && (await locator.isVisible())) {
        const box = await locator.boundingBox();
        if (box !== null && box.height > 0) {
          bars.push({ name, y: box.y, height: box.height });
        }
      }
    }

    expect(
      bars.length,
      "at least CookieConsent and MobileStickyATC mounted",
    ).toBeGreaterThanOrEqual(2);

    bars.sort((a, b) => a.y - b.y);
    for (let i = 0; i < bars.length - 1; i += 1) {
      const upper = bars[i]!;
      const lower = bars[i + 1]!;
      expect(
        upper.y + upper.height,
        `${upper.name} (bottom ${upper.y + upper.height}) overlaps ${lower.name} (top ${lower.y})`,
      ).toBeLessThanOrEqual(lower.y + 1);
    }
  });
});
