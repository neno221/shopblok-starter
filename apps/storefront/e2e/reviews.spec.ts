import type { Page } from "@playwright/test";
import { appEnv } from "./support/app-env";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./support/medusa-admin";
import { checkOut, mailedLink, variantPath, withoutScripts } from "./support/purchase";
import { localStackOnly } from "./support/remote";
import { adminToken, base } from "./support/server";
import { signedForMedusa } from "./support/visitor";

// M8 D159–D162, D167 (T122): reviews on the product page, review pagination by path, batched
// card ratings, D160 Omnibus notice & policy page, language mark, cards template switch, live
// approval revalidation, and features.reviews = false.

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const HOODIE_HANDLE = "demo-heritage-hoodie";
const NOTEBOOK_HANDLE = "demo-dotted-notebook";
const TOTE_HANDLE = "demo-tote-bag";

const stamp = Date.now().toString(36);
let payloadToken = "";
let templatesBefore: GlobalData | undefined;
let siteSettingsBefore: GlobalData | undefined;
let createdReviewId: string | undefined;
let customerToken = "";
let hoodieStorePath = "/us/store";

async function findStoreCard(page: Page, handle: string) {
  for (let p = 1; p <= 8; p++) {
    const path = p === 1 ? "/us/store" : `/us/store/page/${p}`;
    const response = await page.goto(path);
    if (response?.status() === 404) break;
    const card = page
      .locator('[data-slot="product-card"]')
      .filter({ has: page.locator(`a[href$="/products/${handle}"]`) });
    if ((await card.count()) > 0) return { path, card };
  }
  throw new Error(`Product ${handle} not found on /us/store pages 1..8`);
}

async function storeJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${medusaUrl()}${path}`, {
    ...init,
    headers: {
      "x-publishable-api-key": appEnv("storefront", "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY"),
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  return { status: response.status, data: (await response.json()) as T };
}

test.beforeAll(async () => {
  payloadToken = await adminToken();
  [templatesBefore, siteSettingsBefore] = await Promise.all([
    snapshotGlobal(payloadToken, "templates"),
    snapshotGlobal(payloadToken, "site-settings"),
  ]);
});

test.afterAll(async () => {
  if (createdReviewId && customerToken) {
    await storeJson(`/store/customers/me/reviews/${encodeURIComponent(createdReviewId)}`, {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${customerToken}`,
        ...signedForMedusa("DELETE", `/store/customers/me/reviews/${createdReviewId}`),
      },
    }).catch(() => undefined);
  }
  if (payloadToken) {
    const beforeProductPage =
      (templatesBefore?.["productPage"] as Record<string, unknown> | undefined) ?? {};
    const beforeReviews =
      typeof beforeProductPage["reviews"] === "string" ? beforeProductPage["reviews"] : "standard";
    await publishGlobal(payloadToken, "templates", {
      productPage: { reviews: beforeReviews },
    }).catch(() => undefined);

    const beforeFeatures =
      (siteSettingsBefore?.["features"] as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(payloadToken, "site-settings", {
      features: { reviews: true, ...beforeFeatures },
    }).catch(() => undefined);

    // Wait briefly for restored defaults to propagate (SWR) so later specs see standard + reviews on.
    await expect
      .poll(
        async () => {
          const [pdp, p2, store] = await Promise.all([
            fetch(`${base()}/us/products/${HOODIE_HANDLE}`),
            fetch(`${base()}/us/products/${HOODIE_HANDLE}/reviews/2`),
            fetch(`${base()}${hoodieStorePath}`),
          ]);
          if (pdp.status !== 200 || p2.status !== 200 || store.status !== 200) return false;
          const [pdpHtml, p2Html, storeHtml] = await Promise.all([
            pdp.text(),
            p2.text(),
            store.text(),
          ]);
          return (
            pdpHtml.includes('data-slot="reviews-section"') &&
            pdpHtml.includes('data-variant="standard"') &&
            p2Html.includes('data-slot="reviews-section"') &&
            storeHtml.includes('data-slot="product-card-rating"')
          );
        },
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(true)
      .catch(() => undefined);
  }
});

test("seeded reviews render on PDP in / and /us (with and without scripts), with language mark, D160 line, and no pending/rejected", async ({
  browser,
  context,
  page,
}) => {
  // US market (/us): 8 approved reviews, 6 on page 1, average 4.4, German review marked.
  await page.goto(`/us/products/${HOODIE_HANDLE}`);
  const section = page.locator('[data-slot="reviews-section"]');
  await expect(section).toBeVisible();
  await expect(section.locator('[data-slot="rating-summary-average"]')).toHaveText("4.4");
  await expect(section.locator('[data-slot="rating-summary-count"]')).toContainText("8");
  await expect(section.locator('[data-slot="review-item"]')).toHaveCount(6);
  await expect(section.locator('[data-slot="reviews-section-showing"]')).toHaveText(
    "Showing 1 to 6 of 8 reviews",
  );
  // Pending & rejected reviews must never appear.
  await expect(section).not.toContainText("Awaiting moderation");
  await expect(section).not.toContainText("Μη εγκεκριμένο σχόλιο");
  // D160 Omnibus notice and policy link -> navigates to seeded policy page.
  const policy = section.locator('[data-slot="reviews-section-policy"]');
  await expect(policy).toContainText(catalogs.en.organisms.reviewsSection.policyNotice);
  const policyLink = policy.getByRole("link", {
    name: catalogs.en.organisms.reviewsSection.policyLink,
  });
  await expect(policyLink).toHaveAttribute("href", "/us/how-we-check-reviews");
  // Foreign-language review (German) on English page carries notice + WCAG 3.1.2 lang="de".
  const germanItem = section
    .locator('[data-slot="review-item"]')
    .filter({ hasText: "Sehr angenehmer Stoff" });
  await expect(germanItem).toHaveCount(1);
  await expect(germanItem.locator('[data-slot="review-language"]')).toHaveText("Written in German");
  await expect(germanItem.locator('[data-slot="review-heading"]')).toHaveAttribute("lang", "de");
  await expect(germanItem.locator('[data-slot="review-body"]')).toHaveAttribute("lang", "de");

  // BuyBox displays rating summary and links to #reviews.
  const buyBoxRating = page.locator('[data-slot="buy-box"] [data-slot="buy-box-rating"]');
  await expect(buyBoxRating).toBeVisible();
  await expect(buyBoxRating.locator('[data-slot="buy-box-reviews"]')).toHaveAttribute(
    "href",
    "#reviews",
  );

  // Policy page resolves cleanly.
  await page.goto("/us/how-we-check-reviews");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How we check reviews");

  // Primary Greek market (/): localized summary and policy link.
  await page.goto(`/products/${HOODIE_HANDLE}`);
  const greekSection = page.locator('[data-slot="reviews-section"]');
  await expect(greekSection.locator('[data-slot="rating-summary-average"]')).toHaveText("4,4");
  await expect(greekSection.locator('[data-slot="reviews-section-policy"]')).toContainText(
    catalogs.el.organisms.reviewsSection.policyNotice,
  );
  // Greek review on Greek page has NO language notice.
  const greekItem = greekSection
    .locator('[data-slot="review-item"]')
    .filter({ hasText: "Πολύ ζεστό φούτερ" });
  await expect(greekItem).toHaveCount(1);
  await expect(greekItem.locator('[data-slot="review-language"]')).toHaveCount(0);

  // Without JavaScript: page 1 and page 2 work via plain links.
  const noScriptContext = await withoutScripts(browser, context);
  const bare = await noScriptContext.newPage();
  await bare.goto(`/us/products/${HOODIE_HANDLE}`);
  await expect(bare.locator('[data-slot="reviews-section"] [data-slot="review-item"]')).toHaveCount(
    6,
  );
  await bare.getByRole("link", { name: "Page 2", exact: true }).click();
  await expect(bare).toHaveURL(new RegExp(`/us/products/${HOODIE_HANDLE}/reviews/2$`));
  await expect(bare.locator('[data-slot="reviews-section"] [data-slot="review-item"]')).toHaveCount(
    2,
  );
  await expect(bare.locator('[data-slot="reviews-section-showing"]')).toHaveText(
    "Showing 7 to 8 of 8 reviews",
  );
  await noScriptContext.close();
});

test("review pagination routes handle bounds, 404s, noindex, and 0-review products", async ({
  page,
}) => {
  // Page 2 has noindex,follow and pager back to page 1.
  const p2 = await page.goto(`/us/products/${HOODIE_HANDLE}/reviews/2`);
  expect(p2?.status()).toBe(200);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('[data-slot="reviews-section"] [data-slot="review-item"]')).toHaveCount(
    2,
  );
  const page1Link = page
    .locator('[data-slot="reviews-section"]')
    .getByRole("link", { name: "Page 1", exact: true });
  await expect(page1Link).toHaveAttribute("href", `/us/products/${HOODIE_HANDLE}#reviews`);

  // Invalid review pages return 404.
  for (const bad of [
    `/us/products/${HOODIE_HANDLE}/reviews/1`,
    `/us/products/${HOODIE_HANDLE}/reviews/3`,
    `/us/products/${HOODIE_HANDLE}/reviews/0`,
    `/us/products/${NOTEBOOK_HANDLE}/reviews/2`,
  ]) {
    const response = await page.request.get(bad);
    expect(response.status(), bad).toBe(404);
  }

  // 0-review product shows empty state, no rating-summary, and no BuyBox rating.
  await page.goto(`/us/products/${NOTEBOOK_HANDLE}`);
  const emptySection = page.locator('[data-slot="reviews-section"]');
  await expect(emptySection.locator('[data-slot="reviews-section-empty"]')).toBeVisible();
  await expect(emptySection.locator('[data-slot="rating-summary"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="buy-box"] [data-slot="buy-box-rating"]')).toHaveCount(0);
});

test("product cards on listings display batched ratings when approved reviews exist", async ({
  page,
}) => {
  const hoodie = await findStoreCard(page, HOODIE_HANDLE);
  hoodieStorePath = hoodie.path;
  await expect(hoodie.card).toHaveCount(1);
  await expect(hoodie.card.locator('[data-slot="product-card-rating"]')).toContainText("(8)");

  const notebook = await findStoreCard(page, NOTEBOOK_HANDLE);
  await expect(notebook.card).toHaveCount(1);
  await expect(notebook.card.locator('[data-slot="product-card-rating"]')).toHaveCount(0);
});

test("a review written by a buyer appears on PDP only after Medusa Admin approval and revalidation", async ({
  page,
}) => {
  localStackOnly(test, "Medusa's Admin API and verification email log");

  // Look up demo-tote-bag's product id (seeded with 1 approved review, 1 pending).
  const { data: productLookup } = await storeJson<{ products: { id: string; handle: string }[] }>(
    `/store/products?handle=${TOTE_HANDLE}&fields=id,handle`,
  );
  const toteId = productLookup.products[0]?.id;
  expect(toteId).toBeDefined();

  // Register, verify, and sign in on the storefront, then buy demo-tote-bag via purchase.ts.
  const email = `t122-buyer-${stamp}@example.com`;
  const password = "review-buyer-pass-1";
  await page.goto("/us/register");
  const regForm = page.locator('[data-slot="auth-register-form"]');
  await regForm.locator('input[name="email"]').fill(email);
  await regForm.locator('input[name="password"]').fill(password);
  await regForm.locator('input[name="firstName"]').fill("Hannah");
  await regForm.locator('input[name="lastName"]').fill("Mercer");
  await regForm.getByRole("button", { name: catalogs.en.templates.auth.register.submit }).click();
  await expect(page).toHaveURL(/\/us\/verify$/);
  await page.goto(await mailedLink(email, "customer-verification"));

  const loginForm = page.locator('[data-slot="auth-login"]');
  await loginForm.locator('input[name="email"]').fill(email);
  await loginForm.locator('input[name="password"]').fill(password);
  await loginForm.getByRole("button", { name: catalogs.en.templates.auth.login.submit }).click();
  await expect(page).toHaveURL(/\/us\/account$/);

  await page.goto(await variantPath(page, "/us", TOTE_HANDLE));
  const box = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box"]');
  await expect(box.locator('[data-slot="buy-box-add"]')).not.toHaveAttribute("aria-disabled");
  await box.locator('[data-slot="buy-box-add"]').click();
  await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/us/checkout/contact");
  await checkOut(page, {
    words: catalogs.en,
    address: {
      firstName: "Hannah",
      lastName: "Mercer",
      address1: "350 Fifth Avenue",
      city: "New York",
      province: "NY",
      postalCode: "10118",
    },
  });

  // Authenticate as the buyer against Medusa Store API and submit a pending review.
  const authResponse = await fetch(`${medusaUrl()}/auth/customer/emailpass`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...signedForMedusa("POST", "/auth/customer/emailpass"),
    },
    body: JSON.stringify({ email, password }),
  });
  expect(authResponse.status).toBe(200);
  customerToken = ((await authResponse.json()) as { token: string }).token;

  const uniqueTitle = `Sturdy canvas ${stamp}`;
  const created = await storeJson<{ review: { id: string; status: string } }>(
    "/store/customers/me/reviews",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${customerToken}`,
        ...signedForMedusa("POST", "/store/customers/me/reviews"),
      },
      body: JSON.stringify({
        product_id: toteId,
        rating: 5,
        title: uniqueTitle,
        body: "Carries groceries effortlessly and folds flat into a coat pocket.",
        language: "en",
      }),
    },
  );
  expect(created.status).toBe(201);
  expect(created.data.review.status).toBe("pending");
  createdReviewId = created.data.review.id;

  // Pending review must NOT show on PDP.
  await page.goto(`/us/products/${TOTE_HANDLE}`);
  await expect(page.locator('[data-slot="reviews-section"]')).not.toContainText(uniqueTitle);

  // Approve via Medusa Admin API -> triggers shopblok.review.changed -> revalidates PDP.
  const medusa = medusaUrl();
  const medusaAdmin = await medusaAdminToken(medusa);
  await medusaAdminApi(medusa, medusaAdmin, "POST", `/admin/reviews/${createdReviewId}`, {
    status: "approved",
  });

  await expect
    .poll(
      async () => {
        const response = await fetch(`${base()}/us/products/${TOTE_HANDLE}`);
        return response.status === 200 ? await response.text() : "";
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toContain(uniqueTitle);
});

test("templates.productPage.reviews = 'cards' switches the PDP layout", async ({ page }) => {
  await publishGlobal(payloadToken, "templates", { productPage: { reviews: "cards" } });

  await expect
    .poll(
      async () => {
        const response = await fetch(`${base()}/us/products/${HOODIE_HANDLE}`);
        return response.status === 200 ? await response.text() : "";
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toContain('data-variant="cards"');

  await page.goto(`/us/products/${HOODIE_HANDLE}`);
  await expect(page.locator('[data-slot="reviews-section"][data-variant="cards"]')).toBeVisible();
});

test("site-settings.features.reviews = false hides PDP reviews, BuyBox stars, card ratings, and 404s review pages", async ({
  page,
}) => {
  const currentFeatures =
    (siteSettingsBefore?.["features"] as Record<string, unknown> | undefined) ?? {};
  await publishGlobal(payloadToken, "site-settings", {
    features: { ...currentFeatures, reviews: false },
  });

  await expect
    .poll(
      async () => {
        const response = await fetch(`${base()}/us/products/${HOODIE_HANDLE}`);
        if (response.status !== 200) return true;
        return (await response.text()).includes('data-slot="reviews-section"');
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe(false);

  await page.goto(`/us/products/${HOODIE_HANDLE}`);
  await expect(page.locator('[data-slot="reviews-section"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="buy-box"] [data-slot="buy-box-rating"]')).toHaveCount(0);

  await expect
    .poll(
      async () => (await page.request.get(`/us/products/${HOODIE_HANDLE}/reviews/2`)).status(),
      {
        timeout: 60_000,
        intervals: [1_000],
      },
    )
    .toBe(404);

  await expect
    .poll(
      async () => {
        const response = await page.request.get(hoodieStorePath);
        if (response.status() !== 200) return true;
        return (await response.text()).includes('data-slot="product-card-rating"');
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe(false);
  await page.goto(hoodieStorePath);
  await expect(page.locator('[data-slot="product-card-rating"]')).toHaveCount(0);
});
