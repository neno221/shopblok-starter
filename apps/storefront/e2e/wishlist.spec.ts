import type { Page } from "@playwright/test";
import { appEnv } from "./support/app-env";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { medusaUrl } from "./support/medusa-admin";
import { mailedLink, withoutScripts } from "./support/purchase";
import { localStackOnly } from "./support/remote";
import { adminToken, base } from "./support/server";
import { signedForMedusa } from "./support/visitor";

localStackOnly(test, "customer wishlist and guest merge against local Medusa");

const en = catalogs.en;
const auth = en.templates.auth;
const PREFIX = "/us";

const heartButtons = (page: Page) => page.locator('[data-slot="wishlist-toggle-button"]');

async function registerAndVerify(page: Page, email: string, password: string): Promise<void> {
  await page.goto(`${PREFIX}/register`);
  const form = page.locator('[data-slot="auth-register-form"]');
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('input[name="firstName"]').fill("Wish");
  await form.locator('input[name="lastName"]').fill("Tester");
  await form.getByRole("button", { name: auth.register.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/verify$`));
  await page.goto(await mailedLink(email, "customer-verification"));
  await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(auth.login.notices.verified);
}

async function fetchCustomerWishlistIds(email: string, password: string): Promise<string[]> {
  const medusa = medusaUrl();
  const key = appEnv("storefront", "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY");
  const login = await fetch(`${medusa}/auth/customer/emailpass`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...signedForMedusa("POST", "/auth/customer/emailpass"),
    },
    body: JSON.stringify({ email, password }),
  });
  expect(login.status).toBe(200);
  const { token } = (await login.json()) as { token: string };

  const wishlistRes = await fetch(`${medusa}/store/customers/me/wishlist`, {
    headers: {
      "x-publishable-api-key": key,
      authorization: `Bearer ${token}`,
    },
  });
  expect(wishlistRes.status).toBe(200);
  const data = (await wishlistRes.json()) as { product_ids: string[] };
  return data.product_ids;
}

test.describe("wishlist hearts and guest-to-customer merge (M8 T125 part 1)", () => {
  test("guest saves 2 products (listing + PDP), reloads, signs in -> Medusa holds both and localStorage clears; signed-in customer toggles", async ({
    browser,
    page,
  }) => {
    const email = `wish-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    const password = "Wish-Password-123!";

    // Create & verify customer in an isolated context so the main page remains a guest.
    const setupCtx = await browser.newContext();
    const setupPage = await setupCtx.newPage();
    await registerAndVerify(setupPage, email, password);
    await setupCtx.close();

    // 1. Guest saves a product from a listing card in /us/store.
    await page.goto(`${PREFIX}/store`);
    await expect(heartButtons(page).first()).toBeVisible();
    const firstCard = page.locator('[data-slot="product-card"]').first();
    const firstHeart = firstCard.locator('[data-slot="wishlist-toggle-button"]');
    const firstHref = await firstCard.locator('a[href*="/products/"]').first().getAttribute("href");
    await firstHeart.click();
    await expect(firstHeart).toHaveAttribute("aria-pressed", "true");

    // 2. Guest navigates to a different product page and saves from the BuyBox heart.
    const secondCard = page.locator('[data-slot="product-card"]').nth(1);
    const secondHref = await secondCard
      .locator('a[href*="/products/"]')
      .first()
      .getAttribute("href");
    expect(secondHref).toBeTruthy();
    expect(secondHref).not.toBe(firstHref);

    await page.goto(secondHref!);
    const pdpHeart = page
      .locator('[data-slot="buy-box"]')
      .locator('[data-slot="wishlist-toggle-button"]');
    await expect(pdpHeart).toBeVisible();
    await pdpHeart.click();
    await expect(pdpHeart).toHaveAttribute("aria-pressed", "true");

    // 3. Reloading as a guest keeps both hearts saved from localStorage.
    await page.reload();
    await expect(pdpHeart).toHaveAttribute("aria-pressed", "true");
    await page.goto(`${PREFIX}/store`);
    await expect(
      page
        .locator('[data-slot="product-card"]')
        .first()
        .locator('[data-slot="wishlist-toggle-button"]'),
    ).toHaveAttribute("aria-pressed", "true");

    const storedBeforeLogin = await page.evaluate(() =>
      window.localStorage.getItem("shopblok:wishlist"),
    );
    expect(storedBeforeLogin).not.toBeNull();
    const parsedBefore = JSON.parse(storedBeforeLogin!) as { productId: string }[];
    expect(parsedBefore).toHaveLength(2);
    const expectedIdsNewestFirst = parsedBefore.map((entry) => entry.productId);

    // 4. Sign in -> guest wishlist merges once into Medusa and localStorage is cleared.
    await page.goto(`${PREFIX}/login`);
    const loginForm = page.locator('[data-slot="auth-login"]');
    await loginForm.locator('input[name="email"]').fill(email);
    await loginForm.locator('input[name="password"]').fill(password);
    await loginForm.getByRole("button", { name: auth.login.submit }).click();
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));

    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem("shopblok:wishlist")), {
        timeout: 15_000,
      })
      .toBeNull();

    await expect
      .poll(() => fetchCustomerWishlistIds(email, password), { timeout: 15_000 })
      .toEqual(expectedIdsNewestFirst);

    // 5. Signed-in customer unsaves and re-saves on PDP through Medusa.
    await page.goto(secondHref!);
    await expect(pdpHeart).toHaveAttribute("aria-pressed", "true");
    await pdpHeart.click();
    await expect(pdpHeart).toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(async () => (await fetchCustomerWishlistIds(email, password)).length, {
        timeout: 15_000,
      })
      .toBe(1);

    await pdpHeart.click();
    await expect(pdpHeart).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () => (await fetchCustomerWishlistIds(email, password)).length, {
        timeout: 15_000,
      })
      .toBe(2);
  });

  test("omits wishlist hearts when JavaScript is disabled", async ({ browser, page }) => {
    const context = await withoutScripts(browser, page.context());
    const noScriptPage = await context.newPage();
    try {
      await noScriptPage.goto(`${PREFIX}/store`);
      await expect(heartButtons(noScriptPage)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test.describe("features.wishlist off (M8 T125)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(90_000);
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
        features: { ...features, wishlist: true },
      });
      await expect
        .poll(async () => (await fetch(`${base()}/us/store`)).text(), {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toContain(en.molecules.wishlistToggle.save);
    }
  });

  test("omits wishlist hearts on listings and PDP when features.wishlist is false", async ({
    page,
  }) => {
    const features = (published?.features as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "site-settings", {
      features: { ...features, wishlist: false },
    });

    await expect
      .poll(
        async () => {
          const res = await page.request.get("/us/store");
          if (res.status() !== 200) return true;
          return (await res.text()).includes(en.molecules.wishlistToggle.save);
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(false);

    await page.goto("/us/store");
    await expect(heartButtons(page)).toHaveCount(0);

    const firstHref = await page
      .locator('[data-slot="product-card"] a[href*="/products/"]')
      .first()
      .getAttribute("href");
    expect(firstHref).toBeTruthy();
    await page.goto(firstHref!);
    await expect(heartButtons(page)).toHaveCount(0);
  });
});
