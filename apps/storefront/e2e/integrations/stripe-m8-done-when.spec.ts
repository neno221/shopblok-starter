import { expect, test } from "../support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "../support/globals";
import { skipWithoutKeys } from "../support/integration-keys";
import { adminToken, base, freshWithinTwo } from "../support/server";
import { verifyExpressCheckoutDoneWhen } from "../support/stripe-express-done-when";

// M8 D155, D166 (T127): the Express Checkout half of M8's done-when in `integrations-live`,
// verifying Link checkout on the cart page and PDP Buy Now on a separate express cart while
// leaving the shopper's own cart untouched. Skips cleanly when Stripe test keys are absent.

skipWithoutKeys(test, "stripe");
test.describe.configure({ mode: "serial", timeout: 240_000 });

let token = "";
let templatesBefore: GlobalData | undefined;

test.beforeAll(async () => {
  token = await adminToken();
  templatesBefore = await snapshotGlobal(token, "templates");
  const productPage = (templatesBefore["productPage"] as Record<string, unknown> | undefined) ?? {};
  const cart = (templatesBefore["cart"] as Record<string, unknown> | undefined) ?? {};
  if (productPage["express"] === false || cart["express"] === false) {
    await publishGlobal(token, "templates", {
      productPage: { express: true },
      cart: { express: true },
    });
    await expect
      .poll(
        async () =>
          (await freshWithinTwo(async () => {
            const res = await fetch(`${base()}/cart`);
            return res.ok;
          })) > 0,
        { timeout: 30_000 },
      )
      .toBe(true);
  }
});

test.afterAll(async () => {
  if (templatesBefore !== undefined && token !== "") {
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
