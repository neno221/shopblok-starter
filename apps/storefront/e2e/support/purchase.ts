import { readFileSync } from "node:fs";
import {
  expect,
  type Browser,
  type BrowserContext,
  type FrameLocator,
  type Page,
} from "@playwright/test";
import type { catalogs } from "./catalogs";
import { refuseInRemoteMode } from "./remote";

// The purchase's shared steps (T54) for `checkout-cy`, `checkout-us`, `auth` and `markets-switch`,
// against `next start` and the seeded Medusa: a product added from its page, the three checkout
// steps to the receipt, a context without scripts that keeps the cart, and the links Medusa's local
// notification provider prints in its log (`E2E_MEDUSA_LOG`). A market is its path prefix (`""` for
// `/`, `/us`, `/ch/fr`) and its catalog. Next keeps the pages a visitor came from in the document,
// hidden (`<Activity>`), so the locators take the visible ones: roles, or `:visible`.

export type Words = (typeof catalogs)[keyof typeof catalogs];

/** The product every purchase buys: one of the four the build renders ahead (D58). */
export const HANDLE = "demo-heritage-hoodie";

/** The product's first variant's URL in the market, from the page's JSON-LD (as catalog.spec.ts does). */
export async function variantPath(page: Page, prefix = "", handle = HANDLE): Promise<string> {
  const html = await (await page.request.get(`${prefix}/products/${handle}`)).text();
  const text = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(html)?.[1] ?? "";
  const graph = (
    JSON.parse(text) as { "@graph": { "@type": string; offers?: { url: string }[] }[] }
  )["@graph"];
  const url = graph.find((node) => node["@type"] === "Product")?.offers?.[0]?.url;
  if (url === undefined) throw new Error("the product has no offer");
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

/**
 * Adds the product's first variant from its page: the quick cart opens on it. With the quick cart
 * off in the `templates` global (T91: `quickCart: false`), none opens and the header's count reads
 * `count` instead.
 */
export async function add(
  page: Page,
  prefix = "",
  { quickCart = true, count = 1 }: { quickCart?: boolean; count?: number } = {},
): Promise<void> {
  await page.goto(await variantPath(page, prefix));
  const box = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box"]');
  await expect(box.locator('[data-slot="buy-box-add"]')).not.toHaveAttribute("aria-disabled");
  await box.locator('[data-slot="buy-box-add"]').click();
  if (quickCart) {
    await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
    return;
  }
  await expect(page.locator('header [data-slot="cart-badge"]:visible').first()).toHaveText(
    String(count),
  );
  await expect(page.locator('[data-slot="quick-cart"]')).toBeHidden();
}

/** Adds, closes the quick cart and waits for the header's count to read `count`. */
export async function addToCart(page: Page, prefix = "", count = 1): Promise<void> {
  await add(page, prefix);
  await page.keyboard.press("Escape");
  await expect(page.locator('header [data-slot="cart-badge"]')).toHaveText(String(count));
}

/** A context with JavaScript off that carries `from`'s cookies (the cart). */
export async function withoutScripts(
  browser: Browser,
  from: BrowserContext,
): Promise<BrowserContext> {
  return browser.newContext({
    javaScriptEnabled: false,
    storageState: await from.storageState(),
  });
}

/** An address form's inputs by name (`firstName`, `address1`, `province`, `postalCode`, …). */
export type AddressInput = Record<string, string>;

/** The contact step's e-mail and address, typed into the page that shows it (each when given). */
export async function fillContact(
  page: Page,
  words: Words,
  email: string | undefined,
  address: AddressInput = {},
): Promise<void> {
  if (email !== undefined)
    await page.getByLabel(words.templates.checkout.contact.email, { exact: true }).fill(email);
  const form = page.locator('[data-slot="address-form"]:visible');
  for (const [name, value] of Object.entries(address))
    await form.locator(`input[name="${name}"]`).fill(value);
}

export type CheckOut = {
  words: Words;
  /** Typed in the contact step; what is left out is already filled (a signed-in customer's). */
  email?: string;
  address?: AddressInput;
  /**
   * The `one-page` checkout (T86): each step's action comes back at the next step's anchor
   * (`#main-step-<step>`) on the same page, and the review is the steps done, summed up.
   */
  onePage?: boolean;
  /** Runs once the walk has arrived at a step, before it fills or sends it (a spec's own checks). */
  onStep?: (step: CheckoutStep) => Promise<void>;
};

export type CheckoutStep = "contact" | "delivery" | "review";

/**
 * The three steps from the contact page (where `page` is) to the receipt: the seeded shipping
 * option, "Pay later" (or, with Stripe's keys, its test card), the review with what was typed, and
 * "Place order". Answers the receipt's path.
 */
export async function checkOut(
  page: Page,
  { words, email, address, onePage = false, onStep }: CheckOut,
): Promise<string> {
  const at = (step: CheckoutStep) =>
    new RegExp(`/checkout/${step}${onePage && step !== "contact" ? `#main-step-${step}` : ""}$`);
  await expect(page).toHaveURL(at("contact"));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    words.organisms.checkoutSteps.title,
  );
  await onStep?.("contact");
  await fillContact(page, words, email, address);
  await page.getByRole("button", { name: words.templates.checkout.contact.submit }).click();

  await expect(page).toHaveURL(at("delivery"));
  await onStep?.("delivery");
  const shipping = page.locator('[data-slot="checkout-shipping"]:visible input[type="radio"]');
  await expect(shipping).toHaveCount(1);
  await shipping.first().check({ force: true });
  // "Pay later" without Stripe; with Stripe's keys (the live specs, T103) the Payment Element alone,
  // which takes Stripe's test card.
  const system = page.getByText(words.organisms.paymentStep.systemName).first();
  const element = page.locator('[data-slot="payment-element"] iframe').first();
  await expect(system.or(element)).toBeVisible({ timeout: 60_000 });
  const byCard = !(await system.isVisible());
  if (byCard) await typeTestCard(page);
  await page.getByRole("button", { name: words.organisms.paymentStep.submit }).click();

  await expect(page).toHaveURL(at("review"));
  await onStep?.("review");
  // One page sums the steps done up in their own sections; the review step is the button.
  const review = onePage
    ? page.getByRole("main")
    : page.locator('[data-slot="checkout-review"]:visible');
  if (email !== undefined) await expect(review).toContainText(email);
  if (address?.["address1"] !== undefined) await expect(review).toContainText(address["address1"]);
  if (!byCard) await expect(review).toContainText(words.organisms.paymentStep.systemName);
  await page.getByRole("button", { name: words.templates.checkout.review.place }).click();

  // Without scripts the browser keeps the one-page review's anchor across the action's redirect (a
  // `Location` without a fragment takes the request's): the receipt has no such id.
  // Stripe confirms the payment before the order is placed (D117), which takes longer.
  await expect(page).toHaveURL(
    onePage
      ? /\/order\/order_[^/]+\/confirmed(#main-step-review)?$/
      : /\/order\/order_[^/]+\/confirmed$/,
    byCard ? { timeout: 90_000 } : {},
  );
  return new URL(page.url()).pathname;
}

/** Stripe's test card numbers: one without 3-D Secure, one that asks for it, one declined. */
export const TEST_CARDS = {
  visa: "4242424242424242",
  threeDs: "4000002760003184",
  declined: "4000000000000002",
} as const;

/** The Payment Element's frame on the payment step, once it has drawn its tabs. */
export const paymentElement = (page: Page): FrameLocator =>
  page.frameLocator('[data-slot="payment-element"] iframe').first();

/**
 * A Stripe test card typed into an Element's card tab (the payment step's Payment Element unless
 * `frame` names another, such as the account's Setup Element). The one place that knows the
 * Element's fields: the Stripe specs use it, and `checkOut` for a live spec that checks out with
 * Stripe on beside its own integration (PostHog's, Resend's), where "Pay later" is not offered.
 */
export async function typeTestCard(
  page: Page,
  card: string = TEST_CARDS.visa,
  frame: FrameLocator = paymentElement(page),
): Promise<void> {
  await frame.locator('input[name="number"]').fill(card, { timeout: 60_000 });
  await frame.locator('input[name="expiry"]').fill("12 / 34");
  await frame.locator('input[name="cvc"]').fill("123");
  const zip = frame.locator('input[name="postalCode"]');
  if (await zip.isVisible().catch(() => false)) await zip.fill("10118");
}

/** The order's id in a receipt's path. */
export const orderIdOf = (receipt: string) =>
  /\/order\/([^/]+)\/confirmed/.exec(receipt)?.[1] ?? "";

/**
 * The receipt where `page` is: the title and the order's number in the market's words, the
 * buyer's e-mail, totals in `currencySign`, the date the order was placed as the market's clock
 * reads it (D65: the timeline's `<time>` has the instant), and the cart gone afterwards.
 */
export async function expectReceipt(
  page: Page,
  market: { prefix: string; words: Words; htmlLang: string; timeZone: string },
  email: string,
  currencySign: string,
): Promise<void> {
  const { words } = market;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    words.templates.orderConfirmation.title,
  );
  const number = words.templates.orderConfirmation.number.replace(/\{[^}]+\}/, "\\d+");
  await expect(page.locator('[data-slot="order-confirmation-number"]:visible')).toHaveText(
    new RegExp(`^${number}$`),
  );
  await expect(page.getByRole("main")).toContainText(email);
  await expect(page.locator('[data-slot="order-summary-rows"]:visible')).toContainText(
    currencySign,
  );
  const at = await page
    .locator('[data-slot="order-timeline"]:visible time')
    .first()
    .getAttribute("datetime");
  expect(at).not.toBeNull();
  const local = new Intl.DateTimeFormat(market.htmlLang, {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: market.timeZone,
  }).format(new Date(at as string));
  await expect(page.locator('[data-slot="order-confirmation-placed"]:visible')).toContainText(
    local,
  );
  // The cart is gone: the cart page is empty.
  await page.goto(`${market.prefix}/cart`);
  await expect(page.locator('[data-slot="cart-lines"]:visible')).toHaveCount(0);
}

/** What a mailed notification carries: the link and, since T70, the copy (D84). */
export type MailedData = { url?: string; subject?: string; heading?: string; language?: string };

/** The data Medusa's log shows for `to` with `template` (the local notification provider's lines). */
export function mailedData(to: string, template: string): MailedData[] {
  // The remote mode (M7 T118) reads no server's log.
  refuseInRemoteMode("Medusa's log (E2E_MEDUSA_LOG)");
  const file = process.env["E2E_MEDUSA_LOG"];
  if (!file) throw new Error("E2E_MEDUSA_LOG is not set: it is the log of the Medusa under test.");
  const pattern = new RegExp(
    `notification to: '${to.replace(/[.+]/g, "\\$&")}' on the channel: 'email' with template: '${template}' and data: '(.*)'$`,
    "gm",
  );
  return [...readFileSync(file, "utf8").matchAll(pattern)].map(
    (match) => JSON.parse(match[1] ?? "{}") as MailedData,
  );
}

const mailedLinks = (to: string, template: string): string[] =>
  mailedData(to, template).map((data) => data.url ?? "");

/** How many links of `template` went to `to` so far. */
export const mailedCount = (to: string, template: string) => mailedLinks(to, template).length;

/** The newest link of `template` to `to`, once there are more than `after`, as a path to open. */
export async function mailedLink(to: string, template: string, after = 0): Promise<string> {
  let found: string[] = [];
  await expect
    .poll(
      () => {
        found = mailedLinks(to, template);
        return found.length;
      },
      { timeout: 30_000, message: `${template} to ${to} in ${process.env["E2E_MEDUSA_LOG"]}` },
    )
    .toBeGreaterThan(after);
  const url = new URL(found.at(-1) ?? "");
  // The link names STOREFRONT_URL's origin; the page is opened on the server under test.
  return url.pathname + url.search;
}
