import type { BrowserContext, Page, Request } from "@playwright/test";
import { expect, test } from "../support/csp";
import { appEnvOrBlank } from "../support/app-env";
import { catalogs } from "../support/catalogs";
import { doctorOnline, integration, skipWithoutKeys } from "../support/integration-keys";
import {
  decodeBody,
  eventsIn,
  sinkUse,
  startSink,
  type Sink,
  type SinkEvent,
} from "../support/posthog-sink";
import { addToCart, checkOut, mailedLink, orderIdOf } from "../support/purchase";
import { base } from "../support/server";

// M6 D124 (T97) & M9 T130 (SEC-01): PostHog, live. Nothing is sent before analytics consent; after
// it, page views and the shop's events go through the site's own `/ingest` route handler (a POST to
// `/ingest/e/` with its body, which forwards without a trailing-slash redirect and strips browser
// cookies/auth/proxy headers), each with `market` and `locale`; a withdrawal stops it at once and
// removes PostHog's cookie and storage. On the server, Medusa's subscribers send `cart_created` and
// `order_placed` for a consented cart and order only: an order placed without consent, or whose
// consent was withdrawn on the review page, sends nothing.
//
// With CI's sink (both apps' keys are `SINK_KEY` and their host the sink when the PostHog secrets are
// not set) the spec reads what arrived upstream: the browser's events through the `/ingest` proxy,
// and Medusa's batches. With a real key PostHog's answer is all it sees: the browser's requests are
// read on their way out (each a POST that PostHog takes), and `doctor --online` finds the keys
// accepted; the server's events are looked at in PostHog's Activity page (W8).

skipWithoutKeys(test, "posthog");
test.describe.configure({ mode: "serial" });

// posthog-js drops every event from a browser it takes for a bot: a user agent or a brand that says
// `HeadlessChrome`, or `navigator.webdriver`, which Playwright sets. The shop keeps that filter (bots
// are not visitors); the spec's browser looks like the same Chromium a visitor runs.
test.use({
  userAgent: async ({ browser }, provide) => {
    const page = await browser.newPage();
    const agent = await page.evaluate(() => navigator.userAgent);
    await page.close();
    await provide(agent.replace("HeadlessChrome", "Chrome"));
  },
});
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => undefined });
  });
});

const en = catalogs.en;
const ADDRESS = {
  firstName: "Ada",
  lastName: "Lovelace",
  address1: "350 Fifth Avenue",
  city: "New York",
  province: "NY",
  postalCode: "10118",
};

const browserKey = () => appEnvOrBlank("storefront", "NEXT_PUBLIC_POSTHOG_KEY");
const sinkMode = () => sinkUse().all;

/**
 * T103: with Stripe's keys too (all of them live at once), `checkOut` pays with Stripe's test card,
 * which takes longer than "Pay later".
 */
const stripeLive = () => integration("stripe").state === "live";
const STRIPE_SLOW = "the checkouts pay through Stripe's Payment Element";

let sink: Sink | undefined;
test.beforeAll(async () => {
  if (sinkMode()) sink = await startSink();
});
test.afterAll(async () => {
  await sink?.close();
});

/** The browser's requests to the site's `/ingest`, and the events each held. */
function watchIngest(context: BrowserContext) {
  const requests: Request[] = [];
  const events: SinkEvent[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/ingest")) return;
    requests.push(request);
    const body = request.postDataBuffer();
    if (body === null || body.length === 0) return;
    const path = `${url.pathname}${url.search}`;
    try {
      events.push(...eventsIn(decodeBody(path, request.headers(), body), path, request.method()));
    } catch {
      // Not an event batch.
    }
  });
  return { requests, events };
}

const named = (events: SinkEvent[], name: string) => events.filter((each) => each.event === name);
const banner = (page: Page) => page.locator('[data-slot="cookie-consent"]');

/** Says yes to analytics alone, from the banner's dialog. */
async function consentToAnalytics(page: Page) {
  await expect(banner(page)).toBeVisible();
  await page.locator('[data-slot="cookie-consent-choose"]').click();
  await page
    .locator('[data-slot="cookie-consent-dialog"]')
    .getByRole("switch", { name: en.organisms.cookieConsent.analytics })
    .click();
  await page.locator('[data-slot="cookie-consent-dialog-save"]').click();
  await expect(banner(page)).toHaveCount(0);
}

/** Withdraws from the footer's "Cookie settings". */
async function withdraw(page: Page) {
  await page.locator('[data-slot="footer-cookie-settings"]:visible').click();
  await page.locator('[data-slot="cookie-consent-dialog-reject"]').click();
  await expect(page.locator('[data-slot="cookie-consent-dialog"]')).toHaveCount(0);
}

/** PostHog's cookies and storage entries in `page`'s browser (`ph_…`, `__ph…`). */
async function posthogStorage(page: Page): Promise<string[]> {
  const cookies = (await page.context().cookies())
    .map((cookie) => cookie.name)
    .filter((name) => name.startsWith("ph_") || name.startsWith("__ph"));
  const stored = await page.evaluate(() =>
    [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(
      (name) => name.startsWith("ph_") || name.startsWith("__ph"),
    ),
  );
  return [...cookies, ...stored];
}

/** The visitor's PostHog distinct id, from PostHog's cookie. */
async function distinctIdOf(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find(
    (each) => each.name === `ph_${browserKey()}_posthog`,
  );
  expect(cookie, "PostHog's cookie").toBeDefined();
  return (JSON.parse(decodeURIComponent(cookie!.value)) as { distinct_id: string }).distinct_id;
}

test("sends nothing before consent", async ({ page, context }) => {
  const ingest = watchIngest(context);
  await page.goto("/us");
  await expect(banner(page)).toBeVisible();
  await addToCart(page, "/us");
  await page.waitForTimeout(4_000);
  expect(ingest.requests.map((request) => request.url())).toEqual([]);
  expect(await posthogStorage(page)).toEqual([]);
});

test("after analytics consent, page views and the shop's events go through /ingest, then stop at a withdrawal", async ({
  page,
  context,
}) => {
  const ingest = watchIngest(context);
  await page.goto("/us");
  // The home page's first batch is answered before the test leaves the page: a batch still in
  // flight when `page.goto` navigates is cut off and never answered, which the check of every
  // request below would wait on (T109: the consent record's action moved PostHog's first flush
  // a few milliseconds later, onto the navigation).
  const firstBatch = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/ingest/e/",
  );
  await consentToAnalytics(page);
  await firstBatch;
  await addToCart(page, "/us");
  await expect
    .poll(() => named(ingest.events, "product_added_to_cart").length, { timeout: 20_000 })
    .toBe(1);
  await expect
    .poll(() => named(ingest.events, "$pageview").length, { timeout: 20_000 })
    .toBeGreaterThan(0);

  // Each event carries the market and its Medusa locale; the add, what was added.
  for (const event of [
    ...named(ingest.events, "$pageview"),
    ...named(ingest.events, "product_added_to_cart"),
  ])
    expect(event.properties, event.event).toMatchObject({ market: "en-us", locale: "en-US" });
  expect(named(ingest.events, "product_added_to_cart")[0]!.properties).toMatchObject({
    quantity: 1,
    source: "product_page",
  });
  expect(named(ingest.events, "product_viewed")).toHaveLength(1);
  // A POST with its body, and PostHog (or the sink behind Next's rewrite) took it: no redirect.
  const sent = ingest.requests.filter(
    (request) => new URL(request.url()).pathname === "/ingest/e/",
  );
  expect(sent.length).toBeGreaterThan(0);
  for (const request of sent) {
    expect(request.method()).toBe("POST");
    const answer = await request.response();
    expect(answer?.status(), request.url()).toBe(200);
    expect(request.redirectedFrom()).toBeNull();
  }
  if (sink !== undefined) {
    await expect
      .poll(() => named(sink!.events, "product_added_to_cart").length, { timeout: 20_000 })
      .toBeGreaterThan(0);
    expect(sink.requests.some((line) => /^POST \/e\/?(\?|$)/.test(line))).toBe(true);
  }

  // Withdrawn: PostHog's cookie and storage go at once, and nothing more is sent.
  expect(await posthogStorage(page)).not.toEqual([]);
  await withdraw(page);
  await expect.poll(() => posthogStorage(page)).toEqual([]);
  const before = ingest.requests.length;
  await page.goto("/us/store");
  await addToCart(page, "/us", 2);
  await page.waitForTimeout(5_000);
  expect(ingest.requests.slice(before).map((request) => request.url())).toEqual([]);
  expect(await posthogStorage(page)).toEqual([]);
});

test("Medusa sends cart_created and order_placed for a consented order, as the visitor", async ({
  page,
  context,
}) => {
  test.skip(
    sink === undefined,
    "With a real key, the server's events are checked in PostHog (W8).",
  );
  test.slow(stripeLive(), STRIPE_SLOW);
  await page.goto("/us");
  await consentToAnalytics(page);
  // PostHog has made the visitor's id before the first add, so the new cart carries it.
  await expect
    .poll(async () =>
      (await context.cookies()).some((c) => c.name === `ph_${browserKey()}_posthog`),
    )
    .toBe(true);
  const id = await distinctIdOf(context);
  await addToCart(page, "/us");
  await page.goto("/us/checkout/contact");
  const receipt = await checkOut(page, {
    words: en,
    email: `posthog-${Date.now()}@example.com`,
    address: ADDRESS,
  });
  const orderId = orderIdOf(receipt);
  // posthog-node sends its queue every 10 s.
  await expect
    .poll(
      () =>
        named(sink!.events, "order_placed").filter((e) => e.properties["order_id"] === orderId)
          .length,
      {
        timeout: 40_000,
      },
    )
    .toBe(1);
  const placed = named(sink!.events, "order_placed").find(
    (e) => e.properties["order_id"] === orderId,
  )!;
  expect(placed.distinctId).toBe(id);
  expect(placed.properties).toMatchObject({ market: "en-us", locale: "en-US", currency: "usd" });
  expect(JSON.stringify(placed)).not.toContain("@example.com");
  expect(named(sink!.events, "cart_created").some((e) => e.distinctId === id)).toBe(true);
});

test("Medusa sends nothing for an order placed without consent, or withdrawn on the review page", async ({
  browser,
}) => {
  test.skip(
    sink === undefined,
    "With a real key, the server's events are checked in PostHog (W8).",
  );
  test.slow(stripeLive(), STRIPE_SLOW);
  const orders: string[] = [];
  // No consent at all: the banner's "Reject all".
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/us");
    await page.locator('[data-slot="cookie-consent-reject"]').click();
    await addToCart(page, "/us");
    await page.goto("/us/checkout/contact");
    orders.push(
      orderIdOf(
        await checkOut(page, {
          words: en,
          email: `posthog-no-${Date.now()}@example.com`,
          address: ADDRESS,
        }),
      ),
    );
    await context.close();
  }
  // Consent given, then withdrawn on the review page before "Place order".
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/us");
    await consentToAnalytics(page);
    await addToCart(page, "/us");
    await page.goto("/us/checkout/contact");
    orders.push(
      orderIdOf(
        await checkOut(page, {
          words: en,
          email: `posthog-withdrawn-${Date.now()}@example.com`,
          address: ADDRESS,
          onStep: async (step) => {
            if (step === "review") await withdraw(page);
          },
        }),
      ),
    );
    await context.close();
  }
  // Longer than posthog-node's 10 s: anything queued has been sent by now.
  await new Promise((resolve) => setTimeout(resolve, 15_000));
  for (const orderId of orders)
    expect(
      sink!.events.filter((event) => event.properties["order_id"] === orderId),
      orderId,
    ).toEqual([]);
});

// PR 138 review: the register, sign-in and sign-out forms end in a redirect inside the same layout
// (a soft navigation), and PostHog still follows: `signed_up` on the page registering lands on,
// `$identify` with the Medusa id after the sign-in, a new anonymous visitor after the sign-out.
test("follows a registration, a sign-in and a sign-out without a full page load", async ({
  page,
  context,
}) => {
  const auth = en.templates.auth;
  const email = `posthog-auth-${Date.now()}@example.com`;
  const password = "posthog-pass-1";
  const ingest = watchIngest(context);
  await page.goto("/us");
  await consentToAnalytics(page);

  await page.goto("/us/register");
  const register = page.locator('[data-slot="auth-register-form"]');
  await register.locator('input[name="email"]').fill(email);
  await register.locator('input[name="password"]').fill(password);
  await register.locator('input[name="firstName"]').fill("Ada");
  await register.locator('input[name="lastName"]').fill("Tester");
  await register.getByRole("button", { name: auth.register.submit }).click();
  await expect(page).toHaveURL(/\/us\/verify$/);
  await expect.poll(() => named(ingest.events, "signed_up").length, { timeout: 20_000 }).toBe(1);

  await page.goto(await mailedLink(email, "customer-verification"));
  const login = page.locator('[data-slot="auth-login"]');
  await login.locator('input[name="email"]').fill(email);
  await login.locator('input[name="password"]').fill(password);
  await login.getByRole("button", { name: auth.login.submit }).click();
  await expect(page).toHaveURL(/\/us\/account$/);
  let customer = "";
  await expect
    .poll(
      () => {
        customer = named(ingest.events, "$identify").at(-1)?.distinctId ?? "";
        return customer;
      },
      { timeout: 20_000 },
    )
    .toMatch(/^cus_/);

  // SEC-01: while both `_medusa_jwt` and `_shopblok_express_cart` are present on the browser,
  // `/ingest/e/` receives them from the browser and strips every `cookie` header before upstream.
  await context.addCookies([
    {
      name: "_shopblok_express_cart",
      value: "cart_e2e_express_probe",
      url: base(),
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const cookieNames = (await context.cookies()).map((cookie) => cookie.name);
  expect(cookieNames).toEqual(expect.arrayContaining(["_medusa_jwt", "_shopblok_express_cart"]));
  const browserIngestBefore = ingest.requests.length;
  const sinkBefore = sink?.headers.length ?? 0;
  const proxiedEvent = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/ingest/e/",
  );
  await page.goto("/us/store");
  await proxiedEvent;
  const sentToProxy = ingest.requests
    .slice(browserIngestBefore)
    .filter((request) => new URL(request.url()).pathname === "/ingest/e/");
  expect(sentToProxy.length).toBeGreaterThan(0);
  const browserCookieHeader = await sentToProxy[0]!.headerValue("cookie");
  expect(browserCookieHeader ?? "").toContain("_medusa_jwt=");
  expect(browserCookieHeader ?? "").toContain("_shopblok_express_cart=");
  if (sink !== undefined) {
    await expect.poll(() => sink!.headers.length, { timeout: 20_000 }).toBeGreaterThan(sinkBefore);
    expect(
      sink.headers.filter(
        (headers) => headers["cookie"] !== undefined || headers["authorization"] !== undefined,
      ),
      "upstream PostHog sink must receive 0 cookie or authorization headers",
    ).toEqual([]);
  }

  await page.goto("/us/account");
  await page.locator('[data-slot="account-nav-sign-out"]').first().click();
  await expect(page).toHaveURL(/\/us\/login\?notice=signed-out$/);
  // Reset on this page already: PostHog's cookie holds a new anonymous id before any full load.
  await expect.poll(() => distinctIdOf(context), { timeout: 20_000 }).not.toBe(customer);
  const before = ingest.events.length;
  await page.goto("/us/store");
  await expect
    .poll(() => named(ingest.events.slice(before), "$pageview").length, { timeout: 20_000 })
    .toBeGreaterThan(0);
  for (const event of ingest.events.slice(before)) expect(event.distinctId).not.toBe(customer);
});

test("doctor --online finds the keys accepted", async () => {
  const checks = (await doctorOnline()).checks.filter((check) => check.id.startsWith("posthog"));
  expect(checks.length).toBeGreaterThan(0);
  expect(checks.map((check) => [check.id, check.level])).toEqual(
    checks.map((check) => [check.id, "ok"]),
  );
});
