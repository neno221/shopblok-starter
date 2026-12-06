import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./medusa-admin";
import { addToCart, HANDLE, orderIdOf, TEST_CARDS, variantPath } from "./purchase";

// Shared Stripe Express Checkout Link helpers for M8's done-when (D155, D166): used by both
// `e2e/m8-done-when.spec.ts` (keyless-skipping dual spec) and
// `e2e/integrations/stripe-m8-done-when.spec.ts` (`integrations-live`).

const linkModal = (page: Page): FrameLocator =>
  page.frameLocator('iframe[src*="universal-link-modal-inner"]');

async function typeInto(field: Locator, digits: string): Promise<void> {
  await expect(field).toBeVisible({ timeout: 30_000 });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await field.fill("");
    await field.pressSequentially(digits, { delay: 40 });
    if ((await field.inputValue()).replace(/\D/g, "") === digits) return;
  }
  expect((await field.inputValue()).replace(/\D/g, "")).toBe(digits);
}

async function next(modal: FrameLocator): Promise<void> {
  const button = modal.getByRole("button", { name: /./ }).last();
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
}

async function openLink(page: Page, email: string): Promise<FrameLocator> {
  await page
    .frameLocator('[data-slot="express-checkout"] iframe')
    .first()
    .getByRole("button")
    .first()
    .click();
  const modal = linkModal(page);
  await modal.locator("input").first().fill(email, { timeout: 30_000 });
  await next(modal);
  await modal.locator('input[type="tel"]').fill("2015550123", { timeout: 30_000 });
  await next(modal);
  await modal
    .locator('input[name="search-codeControllingInput"]')
    .fill("000000", { timeout: 30_000 });
  return modal;
}

async function fillLinkAddress(
  modal: FrameLocator,
  name: string,
  street: string,
  { country = "CY", postalCode = "1065", city = "Nicosia" } = {},
): Promise<void> {
  const select = modal.locator('select[name="country"]');
  await expect(select).toBeVisible({ timeout: 30_000 });
  await modal.locator('input[name="name"]').fill(name);
  await select.selectOption(country);
  await modal.locator('input[name="addressLine1"]').fill(street);
  await modal.locator('input[name="postalCode"]').fill(postalCode);
  await modal.locator('input[name="locality"]').fill(city);
}

async function payWithLinkCard(
  modal: FrameLocator,
  name: string,
  { card = TEST_CARDS.visa as string, billingCountry = "CY" } = {},
): Promise<void> {
  await typeInto(modal.locator('input[name="cardNumber"]'), card);
  await typeInto(modal.locator('input[name="cardExpiry"]'), "1234");
  await typeInto(modal.locator('input[name="cardCvc"]'), "123");
  await modal.locator('select[name="billingAddress.country"]').selectOption(billingCountry);
  const billingName = modal.locator('input[name="billingAddress.name"]');
  await expect(billingName).toBeVisible();
  await billingName.fill(name);
  await next(modal);
  await expect(modal.locator("body")).toContainText(card.slice(-4), { timeout: 30_000 });
  await next(modal);
}

/**
 * Verifies M8 D155/D166 Express Checkout end-to-end with Stripe test keys:
 * 1) Cart page Link checkout reaches `/order/order_.../confirmed` with the cart's items.
 * 2) PDP Buy Now pays on a separate express cart while the shopper's own cart holds product A untouched.
 */
export async function verifyExpressCheckoutDoneWhen(page: Page): Promise<void> {
  const expressIsland = page.locator('[data-slot="express-checkout"]');
  const medusa = medusaUrl();
  const medusaToken = await medusaAdminToken(medusa);

  // 1. Cart page Link checkout -> receipt.
  await addToCart(page, "");
  await page.goto("/cart");
  await expect(expressIsland).toHaveAttribute("data-express", "shown", { timeout: 60_000 });
  await expect(page.locator('[data-slot="cart-express"]')).toBeVisible();

  const cartEmail = `m8-dw-cart-${Date.now()}@example.com`;
  const cartModal = await openLink(page, cartEmail);
  await fillLinkAddress(cartModal, "Nikos Petrou", "Odos Stasikratous 8");
  await next(cartModal);
  await payWithLinkCard(cartModal, "Nikos Petrou");

  await expect(page).toHaveURL(/\/order\/order_[^/]+\/confirmed$/, { timeout: 90_000 });
  const cartOrderId = orderIdOf(new URL(page.url()).pathname);
  const { order: cartOrder } = await medusaAdminApi<{
    order: { email: string; items: { quantity: number }[] };
  }>(medusa, medusaToken, "GET", `/admin/orders/${cartOrderId}?fields=email,*items`);
  expect(cartOrder.email).toBe(cartEmail);
  expect(cartOrder.items.length).toBeGreaterThanOrEqual(1);

  // 2. PDP Buy Now on separate express cart while shopper's own cart holds product A untouched.
  await page.goto(await variantPath(page, "/us", "demo-ceramic-mug"));
  const addMug = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box-add"]');
  await expect(addMug).not.toHaveAttribute("aria-disabled");
  await addMug.click();
  await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('header [data-slot="cart-badge"]:visible').first()).toHaveText("1");

  await page.goto(await variantPath(page, "/us", HANDLE));
  await page.locator('[data-slot="buy-box-add"]').scrollIntoViewIfNeeded();
  await expect(expressIsland).toHaveAttribute("data-express", "shown", { timeout: 60_000 });

  const buyNowEmail = `m8-dw-pdp-${Date.now()}@example.com`;
  const buyNowModal = await openLink(page, buyNowEmail);
  await fillLinkAddress(buyNowModal, "Alex Buyer", "350 Fifth Ave", {
    country: "US",
    postalCode: "10118",
    city: "New York",
  });
  await next(buyNowModal);
  await payWithLinkCard(buyNowModal, "Alex Buyer", { billingCountry: "US" });

  await expect(page).toHaveURL(/\/order\/order_[^/]+\/confirmed$/, { timeout: 90_000 });
  const buyNowOrderId = orderIdOf(new URL(page.url()).pathname);
  const { order: buyNowOrder } = await medusaAdminApi<{
    order: { email: string; items: { quantity: number; product_handle?: string }[] };
  }>(medusa, medusaToken, "GET", `/admin/orders/${buyNowOrderId}?fields=email,*items`);
  expect(buyNowOrder.email).toBe(buyNowEmail);
  expect(buyNowOrder.items).toHaveLength(1);
  if (buyNowOrder.items[0]?.product_handle !== undefined) {
    expect(buyNowOrder.items[0].product_handle).toBe(HANDLE);
  }

  // Shopper's own cart still holds product A untouched (count === 1).
  await page.goto("/us/cart");
  await expect(page.locator('header [data-slot="cart-badge"]:visible').first()).toHaveText("1");
  await expect(page.locator('[data-slot="cart-lines"]:visible')).toContainText("Mug");
  await expect(page.locator('[data-slot="cart-line-item"]:visible')).toHaveCount(1);
  expect((await page.context().cookies()).some((c) => c.name === "_shopblok_express_cart")).toBe(
    false,
  );
}
