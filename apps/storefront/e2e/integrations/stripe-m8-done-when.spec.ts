import { expect, test } from "../support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "../support/globals";
import { skipWithoutKeys } from "../support/integration-keys";
import { addToCart } from "../support/purchase";
import { adminToken, freshWithinTwo } from "../support/server";
import { verifyExpressCheckoutDoneWhen } from "../support/stripe-express-done-when";

// M8 D155, D166 (T127): the Express Checkout half of M8's done-when in `integrations-live`,
// verifying Link checkout on the cart page and PDP Buy Now on a separate express cart while
// leaving the shopper's own cart untouched. Skips cleanly when Stripe test keys are absent.

skipWithoutKeys(test, "stripe");
test.describe.configure({ mode: "serial", timeout: 240_000 });

let token = "";
let templatesBefore: GlobalData | undefined;
let mutated = false;

test.beforeAll(async ({ browser }) => {
  token = await adminToken();
  templatesBefore = await snapshotGlobal(token, "templates");
  const productPage = (templatesBefore["productPage"] as Record<string, unknown> | undefined) ?? {};
  const cart = (templatesBefore["cart"] as Record<string, unknown> | undefined) ?? {};
  if (productPage["express"] !== true || cart["express"] !== true) {
    mutated = true;
    await publishGlobal(token, "templates", {
      productPage: { express: true },
      cart: { express: true },
    });
    const ctx = await browser.newContext();
    try {
      const setupPage = await ctx.newPage();
      await addToCart(setupPage, "");
      await expect
        .poll(
          async () =>
            (await freshWithinTwo(async () => {
              await setupPage.goto("/cart");
              return (await setupPage.locator('[data-slot="cart-express"]').count()) > 0;
            })) > 0,
          { timeout: 30_000 },
        )
        .toBe(true);
    } finally {
      await ctx.close();
    }
  }
});

test.afterAll(async () => {
  if (mutated && templatesBefore !== undefined && token !== "") {
    const productPage =
      (templatesBefore["productPage"] as Record<string, unknown> | undefined) ?? {};
    const cart = (templatesBefore["cart"] as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(token, "templates", {
      productPage: {
        express: typeof productPage["express"] === "boolean" ? productPage["express"] : true,
      },
      cart: {
        express: typeof cart["express"] === "boolean" ? cart["express"] : true,
      },
    }).catch(() => undefined);
  }
});

test("Express Checkout pays with Link from cart and PDP buy now with shopper cart untouched", async ({
  page,
}) => {
  await verifyExpressCheckoutDoneWhen(page);
});
