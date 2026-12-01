import type { BrowserContext, Page } from "@playwright/test";
import { catalogs } from "./support/catalogs";
import emailCopy from "@shopblok/fixtures/email/templates.json" with { type: "json" };
import {
  addToCart,
  checkOut,
  mailedCount,
  mailedData,
  mailedLink,
  orderIdOf,
  withoutScripts,
  type Words,
} from "./support/purchase";
// M6 D114 (T93): fails a test on any request to a third party an integration talks to.
import { expect, test } from "./support/third-party";
import { localStackOnly } from "./support/remote";

localStackOnly(test, "the order and account e-mails from Medusa's log");

// T53 (D64, SPEC §8.2): the account in `/us`, against `next start` and the seeded Medusa, whose
// e-mails the local notification provider prints in its log (`E2E_MEDUSA_LOG`: CI's
// `$RUNNER_TEMP/servers/medusa.log`). One customer goes the whole way: registers, is refused while
// the address is unverified (no session cookie, the account still asks to sign in), opens the
// verification link, signs in (the customer is created) and sees the dashboard; saves an address
// and finds it filled in at the checkout; places an order, whose return form, with nothing to send
// back yet, shows the returns list (W5); signs out; resets the password and signs
// in with the new one; claims an order placed as a guest with the same address, which the e-mailed
// link accepts. A second customer then asks for the first one's order page and return form by id
// and gets the not-found page (SPEC §11.1: the ownership check, not Medusa, refuses: the Store API answers any
// order by id). The specs share Medusa, so every address is new. The purchase's steps and the
// e-mailed links are `support/purchase.ts`'s (T54).

const en = catalogs.en;
const auth = en.templates.auth;
const PREFIX = "/us";
const ADDRESS = {
  firstName: "Ada",
  lastName: "Lovelace",
  address1: `${Date.now() % 10000} Market Street`,
  city: "San Francisco",
  province: "CA",
  postalCode: "94103",
};
const JWT_COOKIE = "_medusa_jwt";

test.describe.configure({ mode: "serial", timeout: 240_000 });

async function signIn(page: Page, email: string, password: string): Promise<void> {
  const form = page.locator('[data-slot="auth-login"]');
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.getByRole("button", { name: auth.login.submit }).click();
}

async function register(
  page: Page,
  email: string,
  password: string,
  name: string,
  { prefix = PREFIX, words = en }: { prefix?: string; words?: Words } = {},
) {
  const copy = words.templates.auth;
  await page.goto(`${prefix}/register`);
  const form = page.locator('[data-slot="auth-register-form"]');
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('input[name="firstName"]').fill(name);
  await form.locator('input[name="lastName"]').fill("Tester");
  await form.getByRole("button", { name: copy.register.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${prefix}/verify$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy.checkEmail.title);
}

/** Registers, verifies and signs in: a customer with a session, on the dashboard. */
async function newCustomer(page: Page, email: string, password: string, name: string) {
  await register(page, email, password, name);
  await page.goto(await mailedLink(email, "customer-verification"));
  await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(auth.login.notices.verified);
  await signIn(page, email, password);
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));
}

/** The contact step (already filled, or filled here with `email` and ADDRESS) to the receipt; answers the order's id. */
async function buy(page: Page, email?: string): Promise<string> {
  await page.goto(`${PREFIX}/checkout/contact`);
  const address = email === undefined ? undefined : ADDRESS;
  return orderIdOf(await checkOut(page, { words: en, email, address }));
}

const hasSession = async (context: BrowserContext) =>
  (await context.cookies()).some((cookie) => cookie.name === JWT_COOKIE);

const stamp = Date.now();
const first = { email: `t53-a-${stamp}@example.com`, password: "first-pass-1" };
const second = { email: `t53-b-${stamp}@example.com`, password: "second-pass-2" };
let orderId = "";

test("register, refused until verified, verify, sign in, address at the checkout, order, sign out, reset, claim a guest order", async ({
  browser,
  context,
  page,
}) => {
  // A guest order first, with the address the account will have: Medusa puts a checkout with a
  // registered customer's e-mail straight into that account (`findOrCreateCustomerStep`), so only an
  // order placed before the account exists is one to claim.
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  let guestOrder = "";
  let guestNumber = "";
  await test.step("a guest order, before the account exists", async () => {
    await addToCart(guestPage, PREFIX);
    guestOrder = await buy(guestPage, first.email);
    guestNumber = (
      await guestPage.locator('[data-slot="order-confirmation-number"]:visible').innerText()
    ).replace(/\D/g, "");
  });

  await test.step("register: the e-mail to check", async () => {
    await register(page, first.email, first.password, "Ada");
  });

  await test.step("the verification e-mail's copy is Payload's English for /us (T70)", async () => {
    await expect
      .poll(() => mailedData(first.email, "customer-verification").at(-1)?.subject, {
        timeout: 30_000,
      })
      .toBe(emailCopy.templates["verify-email"].en.subject);
  });

  await test.step("an unverified sign-in is refused: no session, the account asks to sign in", async () => {
    await page.goto(`${PREFIX}/login`);
    await signIn(page, first.email, first.password);
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/verify$`));
    expect(await hasSession(context)).toBe(false);
    await page.goto(`${PREFIX}/account`);
    await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(
      auth.login.notices["sign-in-required"],
    );
  });

  await test.step("the verification link, then the sign-in creates the customer", async () => {
    await page.goto(await mailedLink(first.email, "customer-verification"));
    await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(auth.login.notices.verified);
    await expect(page.locator('[data-slot="auth-login"] input[name="email"]')).toHaveValue(
      first.email,
    );
    await signIn(page, first.email, first.password);
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));
    expect(await hasSession(context)).toBe(true);
    await expect(page.locator('[data-slot="account-screen"]')).toContainText(first.email);
  });

  await test.step("a saved address fills the checkout in", async () => {
    await page.goto(`${PREFIX}/account/addresses/new`);
    const form = page.locator('[data-slot="address-form"]:visible');
    for (const [name, value] of Object.entries(ADDRESS))
      await form.locator(`input[name="${name}"]`).fill(value);
    await form.getByRole("button", { name: en.molecules.addressForm.submit }).click();
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/account/addresses$`));
    await expect(page.getByRole("main")).toContainText(ADDRESS.address1);
    await addToCart(page, PREFIX);
    await page.goto(`${PREFIX}/checkout/contact`);
    await expect(page.getByLabel(en.templates.checkout.contact.email, { exact: true })).toHaveValue(
      first.email,
    );
    await expect(
      page.locator('[data-slot="address-form"]:visible input[name="address1"]'),
    ).toHaveValue(ADDRESS.address1);
    orderId = await buy(page);
    await page.goto(`${PREFIX}/account/orders`);
    await expect(page.locator(`a[href$="/account/orders/${orderId}"]`).first()).toBeVisible();
  });

  await test.step("an unfulfilled order's return form shows the returns list", async () => {
    // W5, finding 3: the order is not fulfilled, so nothing on it can go back yet; its return form
    // draws the returns list, with nothing in it, in place of the not-found page.
    await page.goto(`${PREFIX}/account/returns/${orderId}`);
    await expect(page.locator('[data-slot="order-table"][data-empty]:visible')).toContainText(
      en.templates.account.returns.emptyTitle,
    );
    await expect(page.locator('[data-slot="not-found-template"]:visible')).toHaveCount(0);
  });

  await test.step("sign out", async () => {
    await page.goto(`${PREFIX}/account`);
    await page.locator('[data-slot="account-nav-sign-out"]').first().click();
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/login\\?notice=signed-out$`));
    expect(await hasSession(context)).toBe(false);
  });

  await test.step("reset the password and sign in with the new one", async () => {
    const before = mailedCount(first.email, "customer-password-reset");
    await page.goto(`${PREFIX}/forgot-password`);
    const form = page.locator('[data-slot="auth-forgot-form"]');
    await form.locator('input[name="email"]').fill(first.email);
    await form.getByRole("button").click();
    await expect(page.locator('[data-slot="auth-sent"]')).toBeVisible();
    await page.goto(await mailedLink(first.email, "customer-password-reset", before));
    const reset = page.locator('[data-slot="auth-reset-form"]');
    first.password = "first-pass-new";
    await reset.locator('input[name="password"]').fill(first.password);
    await reset.getByRole("button").click();
    await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(
      auth.login.notices["password-reset"],
    );
    await signIn(page, first.email, first.password);
    await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));
  });

  await test.step("claim the order placed as a guest; its e-mail's link accepts", async () => {
    await page.goto(`${PREFIX}/order/lookup`);
    const form = page.locator('[data-slot="order-lookup-form"]');
    await form.locator('input[name="number"]').fill(guestNumber);
    await form.locator('input[name="email"]').fill(first.email.toUpperCase());
    await form.getByRole("button").click();
    await expect(page.locator('[data-slot="order-lookup-sent"]')).toBeVisible();

    // The link goes to the order's address; whoever holds it answers, signed in or not.
    await guestPage.goto(await mailedLink(first.email, "order-transfer-request"));
    await guestPage
      .locator('[data-slot="order-transfer-form"]')
      .getByRole("button", { name: en.templates.orderLookup.transfer.accept })
      .click();
    await expect(guestPage.locator('[data-slot="order-transfer-done"]')).toHaveText(
      en.templates.orderLookup.done.accepted,
    );
    await guest.close();

    await page.goto(`${PREFIX}/account/orders`);
    await expect(page.locator(`a[href$="/account/orders/${guestOrder}"]`).first()).toBeVisible();
  });
});

test("a registration under / gets its verification e-mail in Greek (T70, D84)", async ({
  page,
}) => {
  const greek = { email: `t70-el-${stamp}@example.com`, password: "greek-pass-3" };
  await register(page, greek.email, greek.password, "Eleni", { prefix: "", words: catalogs.el });
  let mailed: { url?: string; subject?: string; heading?: string; language?: string } | undefined;
  await expect
    .poll(
      () => {
        mailed = mailedData(greek.email, "customer-verification").at(-1);
        return mailed?.subject;
      },
      { timeout: 30_000 },
    )
    .toBe(emailCopy.templates["verify-email"].el.subject);
  expect(mailed).toMatchObject({
    heading: emailCopy.templates["verify-email"].el.heading,
    language: "el",
  });
  // The link is the primary market's: no prefix.
  expect(new URL(mailed?.url ?? "").pathname).toBe("/verify");
});

test("another customer's order is the not-found page, its page and its return form", async ({
  context,
  page,
}) => {
  expect(orderId).not.toBe("");
  await newCustomer(page, second.email, second.password, "Grace");
  for (const path of [`/account/orders/${orderId}`, `/account/returns/${orderId}`]) {
    // Next answers a page's `notFound()` with a 200 whose document the browser draws from the
    // payload (checkout-cy.spec.ts), so both are checked: the HTML carries neither the order's
    // e-mail nor its address, and the browser shows the not-found page.
    const html = await (await context.request.get(`${PREFIX}${path}`)).text();
    expect(html, path).not.toContain(first.email);
    expect(html, path).not.toContain(ADDRESS.address1);
    await page.goto(`${PREFIX}${path}`);
    await expect(page.locator('[data-slot="not-found-template"]:visible')).toHaveCount(1);
  }
  // Their own account is still theirs.
  await page.goto(`${PREFIX}/account`);
  await expect(page.locator('[data-slot="account-screen"]')).toContainText(second.email);
});

test("without scripts: the account asks to sign in, the sign-in goes back to it, and the sign-out", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${PREFIX}/account/profile`);
  await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(
    auth.login.notices["sign-in-required"],
  );
  await signIn(page, second.email, second.password);
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/account/profile$`));
  await expect(page.locator('[data-slot="account-profile-email"]')).toContainText(second.email);
  await page.locator('[data-slot="account-nav-sign-out"]').first().click();
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/login\\?notice=signed-out$`));
  expect(await hasSession(context)).toBe(false);
  await context.close();
});

// M7 D144 (T109): a customer's cart whose session has gone (it expired, or another shopper uses the
// computer). Medusa keeps its payment secrets back and refuses its writes, so the cart page and the
// checkout show neither its lines nor a payment, only the sign-in, which comes back; with and
// without scripts. Signing in as its customer brings the cart back.
test("a customer's cart without its session offers sign-in, and the sign-in brings it back", async ({
  browser,
  context,
  page,
}) => {
  const third = { email: `t109-held-${stamp}@example.com`, password: "third-pass-3" };
  await newCustomer(page, third.email, third.password, "Hedy");
  await addToCart(page, PREFIX);
  // The session goes; the cart cookie stays.
  await context.clearCookies({ name: JWT_COOKIE });
  const held = page.locator('[data-slot="held-cart"]');
  const words = en.templates.checkout.held;

  for (const path of ["/cart", "/checkout/contact"]) {
    await page.goto(`${PREFIX}${path}`);
    await expect(held).toBeVisible();
    await expect(held.getByRole("heading", { level: 2 })).toHaveText(words.title);
    await expect(held.getByRole("link", { name: words.signIn })).toHaveAttribute(
      "href",
      `${PREFIX}/login?next=${encodeURIComponent(`${PREFIX}${path}`)}`,
    );
    await expect(page.locator('[data-slot="cart-template"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="checkout-template"]')).toHaveCount(0);
  }

  const noScripts = await withoutScripts(browser, context);
  const plain = await noScripts.newPage();
  await plain.goto(`${PREFIX}/cart`);
  await expect(plain.locator('[data-slot="held-cart"]')).toBeVisible();
  await expect(plain.locator('[data-slot="cart-template"]')).toHaveCount(0);
  await noScripts.close();

  await page.goto(`${PREFIX}/cart`);
  await held.getByRole("link", { name: words.signIn }).click();
  await signIn(page, third.email, third.password);
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/cart$`));
  await expect(page.locator('[data-slot="cart-template"]')).toBeVisible();
  await expect(page.locator('header [data-slot="cart-badge"]')).toHaveText("1");
});

// M7 T109 (SPEC §11.1): with React's taint guard on, the signed-in customer, as
// `lib/medusa/customer.ts` reads it, cannot be handed whole to a Client Component: the test page
// (`/[market]/e2e-taint`, `E2E_TEST_ROUTES=true`) fails on the server, and the answer holds neither
// the e-mail nor the customer's id. One field passes (which is how the test reads the id).
// `taint.spec.ts` has the secrets.
test("the signed-in customer is refused whole by a Client Component, and one field passes", async ({
  page,
}) => {
  const fourth = { email: `taint-${stamp}@example.com`, password: "fourth-pass-4" };
  await newCustomer(page, fourth.email, fourth.password, "Grace");
  const probe = page.getByTestId("taint-probe");

  await page.goto(`${PREFIX}/e2e-taint?leak=id`);
  await expect(probe).toHaveText(/^cus_/);
  const id = (await probe.textContent()) ?? "";
  expect(id).toMatch(/^cus_\w+$/);
  await page.goto(`${PREFIX}/e2e-taint?leak=email`);
  await expect(probe).toHaveText(fourth.email);

  const whole = await page.goto(`${PREFIX}/e2e-taint?leak=customer`);
  const answer = (await whole?.text()) ?? "";
  expect(answer).not.toContain(fourth.email);
  expect(answer).not.toContain(id);
  await expect(page.locator('[data-slot="error-template"]')).toBeVisible();
  await expect(probe).toHaveCount(0);
});
