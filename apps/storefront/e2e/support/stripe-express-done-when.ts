import { expect, type Page } from "@playwright/test";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./medusa-admin";
import { addToCart, HANDLE, orderIdOf, variantPath } from "./purchase";
import { fillLinkAddress, next, openLink, payWithLinkCard } from "./stripe-link";

// Shared Stripe Express Checkout Link helpers for M8's done-when (D155, D166): used by both
// `e2e/m8-done-when.spec.ts` (keyless-skipping dual spec) and
// `e2e/integrations/stripe-m8-done-when.spec.ts` (`integrations-live`).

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
