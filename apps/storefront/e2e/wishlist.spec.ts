import type { Page } from "@playwright/test";
import { appEnv } from "./support/app-env";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./support/medusa-admin";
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
      await expect
        .poll(async () => (await fetch(`${base()}/us/wishlist`)).status, {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toBe(200);
      await expect
        .poll(async () => (await fetch(`${base()}/us/account/wishlist`)).status, {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toBe(200);
      await expect
        .poll(async () => (await fetch(`${base()}/us/account`)).text(), {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toContain('data-slot="header-wishlist"');
    }
  });

  test("omits wishlist hearts on listings and PDP when features.wishlist is false, 404s wishlist routes, and hides AccountNav + header link", async ({
    browser,
    page,
  }) => {
    const email = `wish-off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    const password = "Wish-Password-123!";
    const setupCtx = await browser.newContext();
    const setupPage = await setupCtx.newPage();
    await registerAndVerify(setupPage, email, password);
    await setupCtx.close();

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
    await expect(page.locator('[data-slot="header-wishlist"]')).toHaveCount(0);

    const firstHref = await page
      .locator('[data-slot="product-card"] a[href*="/products/"]')
      .first()
      .getAttribute("href");
    expect(firstHref).toBeTruthy();
    await page.goto(firstHref!);
    await expect(heartButtons(page)).toHaveCount(0);

    await expect
      .poll(async () => (await page.request.get("/us/wishlist")).status(), {
        timeout: 60_000,
        intervals: [1_000],
      })
      .toBe(404);
    const guestWishlistRes = await page.goto("/us/wishlist");
    expect(guestWishlistRes?.status()).toBe(404);

    // Sign in and confirm /account nav omits Wishlist and /account/wishlist answers 404.
    await page.goto("/us/login");
    const loginForm = page.locator('[data-slot="auth-login"]');
    await loginForm.locator('input[name="email"]').fill(email);
    await loginForm.locator('input[name="password"]').fill(password);
    await loginForm.getByRole("button", { name: auth.login.submit }).click();
    await expect(page).toHaveURL(/\/us\/account$/);

    await expect
      .poll(
        async () => {
          await page.goto("/us/account");
          return page
            .locator('[data-slot="account-nav"]')
            .getByRole("link", { name: en.templates.account.nav.wishlist })
            .count();
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(0);

    await expect
      .poll(async () => (await page.request.get("/us/account/wishlist")).status(), {
        timeout: 60_000,
        intervals: [1_000],
      })
      .toBe(404);
    const accountWishlistRes = await page.goto("/us/account/wishlist");
    expect(accountWishlistRes?.status()).toBe(404);
  });
});

test.describe("wishlist page, account tab, header count and layouts (M8 T126 part 2)", () => {
  test("guest saves, sees header count update, views /wishlist, adds to cart and removes; no-JS guest sees notice", async ({
    browser,
    page,
  }) => {
    const wish = en.templates.wishlist;

    // 1. Save 2 products from listing + PDP and verify header wishlist count updates live.
    await page.goto(`${PREFIX}/store`);
    await expect(heartButtons(page).first()).toBeVisible();
    const headerWishlist = page.locator('[data-slot="header-wishlist"]');
    await expect(headerWishlist).toBeVisible();
    await expect(headerWishlist.locator('[data-slot="wishlist-badge"]')).toHaveCount(0);

    await page
      .locator('[data-slot="product-card"]')
      .first()
      .locator('[data-slot="wishlist-toggle-button"]')
      .click();
    await expect(headerWishlist.locator('[data-slot="wishlist-badge"]')).toHaveText("1");

    const secondHref = await page
      .locator('[data-slot="product-card"]')
      .nth(1)
      .locator('a[href*="/products/"]')
      .first()
      .getAttribute("href");
    expect(secondHref).toBeTruthy();
    await page.goto(secondHref!);
    await page
      .locator('[data-slot="buy-box"]')
      .locator('[data-slot="wishlist-toggle-button"]')
      .click();
    await expect(headerWishlist.locator('[data-slot="wishlist-badge"]')).toHaveText("2");

    // 2. Follow header link to /us/wishlist.
    await headerWishlist.click();
    await expect(page).toHaveURL(`${base()}${PREFIX}/wishlist`);
    await expect(
      page.locator('[data-slot="wishlist-template"] [data-slot="wishlist-count"]'),
    ).toHaveText("2 items");
    const items = page.locator('[data-slot="wishlist-item"]');
    await expect(items).toHaveCount(2);

    // 3. Add one item to cart (or choose options if multi-variant) and remove both items.
    const addButtons = page.locator('[data-slot="wishlist-add-to-cart"]');
    if ((await addButtons.count()) > 0) {
      await addButtons.first().click();
      await expect
        .poll(() => page.locator('[data-slot="cart-badge"]').textContent(), { timeout: 10_000 })
        .toBeTruthy();
    }

    await page.locator('[data-slot="wishlist-remove"]').first().click();
    await expect(items).toHaveCount(1);
    await expect(
      page.locator('[data-slot="wishlist-template"] [data-slot="wishlist-count"]'),
    ).toHaveText("1 item");
    await expect(headerWishlist.locator('[data-slot="wishlist-badge"]')).toHaveText("1");

    await page.reload();
    await expect(items).toHaveCount(1);

    await page.locator('[data-slot="wishlist-remove"]').first().click();
    await expect(page.locator('[data-slot="wishlist-empty"]')).toBeVisible();
    await expect(headerWishlist.locator('[data-slot="wishlist-badge"]')).toHaveCount(0);

    // 4. Guest without JavaScript sees the browser-only notice and sign-in link.
    const noJsCtx = await withoutScripts(browser, page.context());
    const noJsPage = await noJsCtx.newPage();
    try {
      await noJsPage.goto(`${PREFIX}/wishlist`);
      await expect(noJsPage.locator('[data-slot="wishlist-guest-noscript"]')).toContainText(
        wish.guestNoScript,
      );
      await expect(noJsPage.locator('[data-slot="wishlist-guest-signin"]')).toHaveAttribute(
        "href",
        `${PREFIX}/login?next=${encodeURIComponent(`${PREFIX}/wishlist`)}`,
      );
    } finally {
      await noJsCtx.close();
    }
  });

  test("signed-in wishlist works with & without JS, shows in /account/wishlist after Orders, and marks out-of-market products", async ({
    browser,
    page,
  }) => {
    const email = `wish-p2-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    const password = "Wish-Password-123!";
    await registerAndVerify(page, email, password);

    await page.goto(`${PREFIX}/login`);
    const loginForm = page.locator('[data-slot="auth-login"]');
    await loginForm.locator('input[name="email"]').fill(email);
    await loginForm.locator('input[name="password"]').fill(password);
    await loginForm.getByRole("button", { name: auth.login.submit }).click();
    await expect(page).toHaveURL(`${base()}${PREFIX}/account`);

    // AccountNav places Wishlist right after Orders.
    const navLinks = await page
      .locator('[data-slot="account-nav"] a[href]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
    const ordersIdx = navLinks.findIndex((href) => href.endsWith("/account/orders"));
    const wishlistIdx = navLinks.findIndex((href) => href.endsWith("/account/wishlist"));
    expect(ordersIdx).toBeGreaterThanOrEqual(0);
    expect(wishlistIdx).toBe(ordersIdx + 1);

    // Save a single-variant product (or first product) from /us/store.
    await page.goto(`${PREFIX}/store`);
    await page
      .locator('[data-slot="product-card"]')
      .first()
      .locator('[data-slot="wishlist-toggle-button"]')
      .click();
    await expect(
      page.locator('[data-slot="header-wishlist"] [data-slot="wishlist-badge"]'),
    ).toHaveText("1");

    // Verify /us/account/wishlist shows it.
    await page.goto(`${PREFIX}/account/wishlist`);
    await expect(page.locator('[data-slot="wishlist-item"]')).toHaveCount(1);

    // Create a temporary single-variant product, save it to customer wishlist, then unpublish it so it becomes unavailable in market.
    const mToken = await medusaAdminToken();
    const medusa = medusaUrl();
    const { sales_channels = [] } = await medusaAdminApi<{
      sales_channels?: { id: string }[];
    }>(medusa, mToken, "GET", "/admin/sales-channels?limit=1");
    const { product: tempProduct } = await medusaAdminApi<{
      product: { id: string; variants: { id: string }[] };
    }>(medusa, mToken, "POST", "/admin/products", {
      title: `Temp Wish ${Date.now()}`,
      handle: `temp-wish-${Date.now()}`,
      status: "published",
      ...(sales_channels[0]?.id ? { sales_channels: [{ id: sales_channels[0].id }] } : {}),
      options: [{ title: "Size", values: ["One"] }],
      variants: [
        {
          title: "One",
          options: { Size: "One" },
          manage_inventory: false,
          prices: [{ currency_code: "usd", amount: 25 }],
        },
      ],
    });

    try {
      // Save the temporary product via PDP heart.
      const tempDetail = await medusaAdminApi<{ product: { handle: string } }>(
        medusa,
        mToken,
        "GET",
        `/admin/products/${tempProduct.id}`,
      );
      await page.goto(`${PREFIX}/products/${tempDetail.product.handle}`);
      const pdpHeart = page
        .locator('[data-slot="buy-box"]')
        .locator('[data-slot="wishlist-toggle-button"]');
      await expect(pdpHeart).toBeVisible();
      await pdpHeart.click();
      await expect(pdpHeart).toHaveAttribute("aria-pressed", "true");

      // Without JS: Invalid quantity on add-to-cart form redirects back with flash error banner.
      const noJsCtx = await withoutScripts(browser, page.context());
      const noJsPage = await noJsCtx.newPage();
      try {
        await noJsPage.goto(`${PREFIX}/wishlist`);
        const tempItem = noJsPage.locator(
          `[data-slot="wishlist-item"][data-product-id="${tempProduct.id}"]`,
        );
        await expect(tempItem).toBeVisible();
        await tempItem
          .locator('[data-slot="wishlist-add-form"] input[name="quantity"]')
          .evaluate((el) => {
            (el as HTMLInputElement).value = "100";
          });
        await tempItem.locator('[data-slot="wishlist-add-to-cart"]').click();
        await expect(noJsPage).toHaveURL(new RegExp(`${PREFIX}/wishlist\\?f=`));
        await expect(noJsPage.locator('[data-slot="wishlist-error"]')).toBeVisible();

        // Without JS: Add temp product to cart via form on /us/wishlist -> lands on /us/cart.
        await noJsPage.goto(`${PREFIX}/wishlist`);
        await expect(tempItem).toBeVisible();
        await tempItem.locator('[data-slot="wishlist-add-to-cart"]').click();
        await expect(noJsPage).toHaveURL(`${base()}${PREFIX}/cart`);
        await expect(noJsPage.locator('[data-slot="cart-line-item"]')).toHaveCount(1);

        // Unpublish temp product in Medusa so it leaves the market/channel.
        await medusaAdminApi(medusa, mToken, "POST", `/admin/products/${tempProduct.id}`, {
          status: "draft",
        });

        await noJsPage.goto(`${PREFIX}/wishlist`);
        const unavailableItem = noJsPage.locator(
          `[data-slot="wishlist-item"][data-product-id="${tempProduct.id}"]`,
        );
        await expect(unavailableItem.locator('[data-slot="wishlist-unavailable"]')).toHaveText(
          en.templates.wishlist.unavailable,
        );
        await expect(unavailableItem.locator('[data-slot="wishlist-add-to-cart"]')).toHaveCount(0);

        // Remove unavailable item without JS.
        await unavailableItem.locator('[data-slot="wishlist-remove"]').click();
        await expect(noJsPage).toHaveURL(`${base()}${PREFIX}/wishlist`);
        await expect(
          noJsPage.locator(`[data-slot="wishlist-item"][data-product-id="${tempProduct.id}"]`),
        ).toHaveCount(0);
      } finally {
        await noJsCtx.close();
      }
    } finally {
      await fetch(`${medusa}/admin/products/${tempProduct.id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${mToken}` },
      });
    }
  });
});

test.describe("wishlist templates (grid & list) and header.utilities.wishlist (M8 T126)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(90_000);
  let token = "";
  let templatesSnapshot: GlobalData | undefined;
  let headerSnapshot: GlobalData | undefined;

  test.beforeAll(async () => {
    token = await adminToken();
    templatesSnapshot = await snapshotGlobal(token, "templates");
    headerSnapshot = await snapshotGlobal(token, "header");
  });

  test.afterAll(async () => {
    if (templatesSnapshot !== undefined) {
      await publishGlobal(token, "templates", templatesSnapshot, "all");
      await expect
        .poll(async () => (await fetch(`${base()}/us/wishlist`)).text(), {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toContain('data-variant="grid"');
    }
    if (headerSnapshot !== undefined) {
      await publishGlobal(token, "header", headerSnapshot, "all");
      await expect
        .poll(async () => (await fetch(`${base()}/us/store`)).text(), {
          timeout: 60_000,
          intervals: [1_000],
        })
        .toContain('data-slot="header-wishlist"');
    }
  });

  test("switches /wishlist between grid and list layouts via templates global", async ({
    page,
  }) => {
    await page.goto(`${PREFIX}/wishlist`);
    await expect(page.locator('[data-slot="wishlist-template"]')).toHaveAttribute(
      "data-variant",
      "grid",
    );

    await publishGlobal(token, "templates", { wishlist: { variant: "list" } });
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`${PREFIX}/wishlist`);
          return (await res.text()).includes('data-variant="list"');
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(true);

    await page.goto(`${PREFIX}/wishlist`);
    await expect(page.locator('[data-slot="wishlist-template"]')).toHaveAttribute(
      "data-variant",
      "list",
    );
  });

  test("hides the header wishlist link when header.utilities.wishlist is false", async ({
    page,
  }) => {
    const utilities = (headerSnapshot?.utilities as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "header", {
      utilities: { ...utilities, wishlist: false },
    });
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`${PREFIX}/store`);
          return (await res.text()).includes('data-slot="header-wishlist"');
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(false);

    await page.goto(`${PREFIX}/store`);
    await expect(page.locator('[data-slot="header-wishlist"]')).toHaveCount(0);
  });

  test("shows live wishlist count inside the mobile drawer for minimal header", async ({
    page,
  }) => {
    const utilities = (headerSnapshot?.utilities as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "header", {
      design: "minimal",
      utilities: { ...utilities, wishlist: true },
    });
    await expect
      .poll(
        async () => {
          const res = await page.request.get(`${PREFIX}/store`);
          return (await res.text()).includes('data-variant="minimal"');
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(true);

    await page.goto(`${PREFIX}/store`);
    await expect(page.locator('[data-variant="minimal"]')).toBeVisible();
    await page
      .locator('[data-slot="product-card"]')
      .first()
      .locator('[data-slot="wishlist-toggle-button"]')
      .click();

    await page.locator('[data-slot="mobile-nav-trigger"]').click();
    const drawer = page.locator('[data-slot="mobile-nav-drawer"]');
    await expect(drawer).toBeVisible();
    await expect(
      drawer.locator('[data-slot="header-wishlist"] [data-slot="wishlist-badge"]'),
    ).toHaveText("1");
  });
});
