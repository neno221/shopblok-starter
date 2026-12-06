import type { Locator, Page } from "@playwright/test";
import { catalogs } from "./support/catalogs";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { skipWithoutKeys } from "./support/integration-keys";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./support/medusa-admin";
import { api, syncedId } from "./support/payload-rest";
import { checkOut, mailedLink, variantPath } from "./support/purchase";
import { localStackOnly } from "./support/remote";
import { adminToken, base, freshWithinTwo } from "./support/server";
import { verifyExpressCheckoutDoneWhen } from "./support/stripe-express-done-when";
import { expect, test } from "./support/third-party";

// M8 D155 (T127): The M8 done-when end-to-end:
// 1. Reviews: buyer order -> submit -> pending hidden -> Admin approve+feature -> PDP, card stars,
//    JSON-LD AggregateRating+Review, and CMS testimonials block with D160 policy line.
// 2. Wishlist: guest saves on /us -> reload keeps aria-pressed -> sign in clears localStorage ->
//    /us/account/wishlist tab holds the saved item.
// 3. Compare: 3 products with cookie banner unanswered -> banner + tray visible & non-overlapping,
//    all bar controls & Tab-reached footer link unobstructed (WCAG 2.4.11) -> /us/compare?ids=...
// 4. Switches off: site-settings.features & templates.express off -> controls, ratings, JSON-LD
//    hidden and all M8 routes return 404.
// 5. Express Checkout (with Stripe test keys): Cart page Link checkout to receipt, and PDP Buy Now
//    on a separate cart leaving the shopper's own cart untouched (skips without keys).

localStackOnly(
  test,
  "uses Mailpit verification links, Payload globals/pages, and Medusa Admin APIs",
);
test.use({ skipThirdPartyCheckWhenStripeKeyed: true });
test.describe.configure({ mode: "serial", timeout: 300_000 });

const en = catalogs.en;
const PREFIX = "/us";
const HOODIE_HANDLE = "demo-heritage-hoodie";
const NOTEBOOK_HANDLE = "demo-dotted-notebook";
const US_ADDRESS = {
  firstName: "Grace",
  lastName: "Hopper",
  address1: "350 Fifth Avenue",
  city: "New York",
  province: "NY",
  postalCode: "10118",
};

const stamp = Date.now().toString(36);
let payloadToken = "";
let medusaToken = "";
let siteSettingsBefore: GlobalData | undefined;
let templatesBefore: GlobalData | undefined;
let globalsMutated = false;
let hoodieListingPath = `${PREFIX}/store`;
const createdPageIds = new Set<number>();
const createdReviewIds = new Set<string>();

function jsonLdProducts(html: string): Record<string, unknown>[] {
  const nodes = [
    ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
  ].flatMap(([, body = ""]) => {
    const data = JSON.parse(body) as Record<string, unknown>;
    return Array.isArray(data["@graph"]) ? (data["@graph"] as Record<string, unknown>[]) : [data];
  });
  return nodes.filter((node) => node["@type"] === "Product");
}

async function registerVerifyAndSignIn(
  page: Page,
  email: string,
  password: string,
  firstName: string,
): Promise<void> {
  await page.goto(`${PREFIX}/register`);
  const regForm = page.locator('[data-slot="auth-register-form"]');
  await regForm.locator('input[name="email"]').fill(email);
  await regForm.locator('input[name="password"]').fill(password);
  await regForm.locator('input[name="firstName"]').fill(firstName);
  await regForm.locator('input[name="lastName"]').fill("Tester");
  await regForm.getByRole("button", { name: en.templates.auth.register.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/verify$`));
  await page.goto(await mailedLink(email, "customer-verification"));
  await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(
    en.templates.auth.login.notices.verified,
  );

  const loginForm = page.locator('[data-slot="auth-login"]');
  await loginForm.locator('input[name="email"]').fill(email);
  await loginForm.locator('input[name="password"]').fill(password);
  await loginForm.getByRole("button", { name: en.templates.auth.login.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));
}

async function findStoreCard(page: Page, handle: string) {
  for (let p = 1; p <= 8; p++) {
    const path = p === 1 ? `${PREFIX}/store` : `${PREFIX}/store/page/${p}`;
    const response = await page.goto(path);
    if (response?.status() === 404) break;
    const card = page
      .locator('[data-slot="product-card"]')
      .filter({ has: page.locator(`a[href$="/products/${handle}"]`) });
    if ((await card.count()) > 0) return { path, card };
  }
  throw new Error(`Product ${handle} not found on ${PREFIX}/store pages 1..8`);
}

async function rejectReview(id: string): Promise<void> {
  const response = await fetch(`${medusaUrl()}/admin/reviews/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${medusaToken}`, "content-type": "application/json" },
    body: JSON.stringify({ status: "rejected", featured: false }),
  });
  if (!response.ok) {
    throw new Error(
      `rejectReview(${id}) failed (${response.status}): ${await response.text().catch(() => "")}`,
    );
  }
}

async function expectBarControlsUnobstructed(
  bar: Locator,
  otherBar: Locator,
  label: string,
): Promise<void> {
  const otherBox = await otherBar.boundingBox();
  expect(otherBox, `${label} peer bounding box`).not.toBeNull();
  const controls = bar.locator("a[href]:visible, button:visible:not([disabled])");
  const total = await controls.count();
  expect(total, `${label} controls`).toBeGreaterThan(0);

  for (let i = 0; i < total; i += 1) {
    const control = controls.nth(i);
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    expect(box, `${label} control ${i} box`).not.toBeNull();
    const overlapsOther = !(
      box!.y + box!.height <= otherBox!.y + 1 ||
      box!.y >= otherBox!.y + otherBox!.height - 1 ||
      box!.x + box!.width <= otherBox!.x + 1 ||
      box!.x >= otherBox!.x + otherBox!.width - 1
    );
    expect(overlapsOther, `${label} control ${i} overlaps peer bar`).toBe(false);
    const unobstructed = await control.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return top !== null && el.contains(top);
    });
    expect(unobstructed, `${label} control ${i} obscured`).toBe(true);
  }
}

async function restoreDefaults(): Promise<void> {
  const beforeFeatures =
    (siteSettingsBefore?.["features"] as Record<string, unknown> | undefined) ?? {};
  await publishGlobal(payloadToken, "site-settings", {
    features: { reviews: true, wishlist: true, compare: true, ...beforeFeatures },
  });
  const beforeProductPage =
    (templatesBefore?.["productPage"] as Record<string, unknown> | undefined) ?? {};
  const beforeCart = (templatesBefore?.["cart"] as Record<string, unknown> | undefined) ?? {};
  await publishGlobal(payloadToken, "templates", {
    productPage: {
      express:
        typeof beforeProductPage["express"] === "boolean" ? beforeProductPage["express"] : true,
    },
    cart: {
      express: typeof beforeCart["express"] === "boolean" ? beforeCart["express"] : true,
    },
  });
  const storePath = `${PREFIX}/store`;
  const checkSeparateHoodieListing = hoodieListingPath !== storePath;
  await expect
    .poll(
      async () =>
        (await freshWithinTwo(async () => {
          const [
            pdp,
            reviewPage,
            reviewsPage2,
            compare,
            wishlist,
            accountWishlist,
            store,
            hoodieListing,
          ] = await Promise.all([
            fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}`),
            fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}/review`),
            fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}/reviews/2`),
            fetch(`${base()}${PREFIX}/compare`),
            fetch(`${base()}${PREFIX}/wishlist`),
            fetch(`${base()}${PREFIX}/account/wishlist`),
            fetch(`${base()}${storePath}`),
            checkSeparateHoodieListing
              ? fetch(`${base()}${hoodieListingPath}`)
              : Promise.resolve(null),
          ]);
          if (
            pdp.status !== 200 ||
            reviewPage.status !== 200 ||
            reviewsPage2.status !== 200 ||
            compare.status !== 200 ||
            wishlist.status !== 200 ||
            accountWishlist.status !== 200 ||
            store.status !== 200 ||
            (hoodieListing !== null && hoodieListing.status !== 200)
          ) {
            return false;
          }
          const [pdpHtml, reviewHtml, storeHtml, hoodieListingHtml] = await Promise.all([
            pdp.text(),
            reviewPage.text(),
            store.text(),
            hoodieListing !== null ? hoodieListing.text() : Promise.resolve(""),
          ]);
          const listingHtml = checkSeparateHoodieListing ? hoodieListingHtml : storeHtml;
          return (
            pdpHtml.includes('data-slot="reviews-section"') &&
            pdpHtml.includes('data-slot="header-wishlist"') &&
            pdpHtml.includes("comparePath") &&
            reviewHtml.includes('data-slot="write-review-template"') &&
            storeHtml.includes('data-slot="header-wishlist"') &&
            storeHtml.includes("comparePath") &&
            listingHtml.includes('data-slot="header-wishlist"') &&
            listingHtml.includes("comparePath") &&
            listingHtml.includes('data-slot="product-card-rating"')
          );
        })) > 0,
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe(true);
}

test.beforeAll(async () => {
  [payloadToken, medusaToken] = await Promise.all([adminToken(), medusaAdminToken()]);
  [siteSettingsBefore, templatesBefore] = await Promise.all([
    snapshotGlobal(payloadToken, "site-settings"),
    snapshotGlobal(payloadToken, "templates"),
  ]);
});

test.afterAll(async () => {
  for (const id of createdReviewIds) {
    await rejectReview(id).catch(() => undefined);
  }
  for (const pageId of createdPageIds) {
    await api(payloadToken, "DELETE", `/api/pages/${pageId}`).catch(() => undefined);
  }
  if (payloadToken !== "" && globalsMutated) {
    await restoreDefaults().catch(() => undefined);
  }
});

test("1. customer buys, submits review (pending hidden), staff approves+features -> PDP, card stars, JSON-LD, and testimonials", async ({
  page,
}) => {
  const email = `m8-dw-rev-${stamp}@example.com`;
  const password = "M8-DoneWhen-Pass-1!";
  const reviewTitle = `Dot grid favorite ${stamp}`;
  const reviewBody = `Clean dot grid paper (${stamp}) that lies flat on the desk without bleeding ink.`;

  const [{ products }, syncedNotebookId] = await Promise.all([
    medusaAdminApi<{ products: { id: string }[] }>(
      medusaUrl(),
      medusaToken,
      "GET",
      `/admin/products?handle=${encodeURIComponent(NOTEBOOK_HANDLE)}&limit=1`,
    ),
    syncedId("products", NOTEBOOK_HANDLE),
  ]);
  const notebookProductId = products[0]?.id;
  expect(notebookProductId).toBeTruthy();

  let reviewId: string | undefined;
  let cmsPageId: number | undefined;
  let listingCardPath = `${PREFIX}/store`;

  try {
    // 1. Register, verify, sign in, and place a real order holding demo-dotted-notebook.
    await registerVerifyAndSignIn(page, email, password, "Ada");
    await page.goto(await variantPath(page, PREFIX, NOTEBOOK_HANDLE));
    const box = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box"]');
    await expect(box.locator('[data-slot="buy-box-add"]')).not.toHaveAttribute("aria-disabled");
    await box.locator('[data-slot="buy-box-add"]').click();
    await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`${PREFIX}/checkout/contact`);
    const receiptPath = await checkOut(page, { words: en, address: US_ADDRESS });
    expect(receiptPath).toMatch(/\/order\/order_[^/]+\/confirmed$/);

    // 2. Submit a 4-star review on /{m}/products/{handle}/review.
    await page.goto(`${PREFIX}/products/${NOTEBOOK_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "form",
    );
    const form = page.locator('[data-slot="review-form"]');
    await form.locator('input[name="rating"][value="4"]').check({ force: true });
    await form.locator('input[name="title"]').fill(reviewTitle);
    await form.locator('textarea[name="body"]').fill(reviewBody);
    await form.locator('button[type="submit"]').click();

    await expect(page).toHaveURL(
      new RegExp(`${PREFIX}/products/${NOTEBOOK_HANDLE}/review\\?sent=1$`),
    );
    await expect(page.locator('[data-slot="write-review-thanks"]')).toBeVisible();

    await page.goto(`${PREFIX}/products/${NOTEBOOK_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-status"]')).toHaveAttribute(
      "data-status",
      "pending",
    );

    const adminList = await medusaAdminApi<{
      reviews: { id: string; body: string; status: string }[];
    }>(
      medusaUrl(),
      medusaToken,
      "GET",
      `/admin/reviews?product_id=${encodeURIComponent(notebookProductId!)}&limit=50`,
    );
    const pendingReview = adminList.reviews.find((r) => r.body.includes(reviewBody));
    expect(pendingReview).toBeDefined();
    expect(pendingReview?.status).toBe("pending");
    reviewId = pendingReview!.id;
    createdReviewIds.add(reviewId);

    // 3. Pending review must NOT appear on PDP, listing cards, or JSON-LD.
    await page.goto(`${PREFIX}/products/${NOTEBOOK_HANDLE}`);
    await expect(page.locator('[data-slot="reviews-section"]')).not.toContainText(reviewBody);
    const pendingProducts = jsonLdProducts(await page.content());
    expect(pendingProducts).toHaveLength(1);
    expect(pendingProducts[0]?.["aggregateRating"]).toBeUndefined();
    expect(pendingProducts[0]?.["review"]).toBeUndefined();
    const pendingCard = await findStoreCard(page, NOTEBOOK_HANDLE);
    listingCardPath = pendingCard.path;
    await expect(pendingCard.card.locator('[data-slot="product-card-rating"]')).toHaveCount(0);

    // 4. Approve AND feature via Medusa Admin API and wait for revalidation.
    await medusaAdminApi(medusaUrl(), medusaToken, "POST", `/admin/reviews/${reviewId}`, {
      status: "approved",
      featured: true,
    });

    await expect
      .poll(
        async () =>
          (await freshWithinTwo(async () => {
            const res = await fetch(`${base()}${PREFIX}/products/${NOTEBOOK_HANDLE}`);
            return res.ok && (await res.text()).includes(reviewBody);
          })) > 0,
        { timeout: 60_000, intervals: [500] },
      )
      .toBe(true);

    // (a) PDP reviews section & BuyBox stars.
    await page.goto(`${PREFIX}/products/${NOTEBOOK_HANDLE}`);
    await page.reload();
    const section = page.locator('[data-slot="reviews-section"]');
    await expect(section).toContainText(reviewTitle);
    await expect(section).toContainText(reviewBody);
    await expect(section.locator('[data-slot="rating-summary-average"]')).toHaveText("4.0");
    await expect(section.locator('[data-slot="rating-summary-count"]')).toContainText("1");
    await expect(page.locator('[data-slot="buy-box"] [data-slot="buy-box-rating"]')).toBeVisible();

    // (c) Product page JSON-LD AggregateRating + Review matching rounded average.
    const pdpHtml = await page.content();
    const pageAverage = Number(
      ((await section.locator('[data-slot="rating-summary-average"]').textContent()) ?? "")
        .trim()
        .replace(",", "."),
    );
    const [productNode] = jsonLdProducts(pdpHtml);
    expect(productNode).toBeDefined();
    expect(productNode?.["aggregateRating"]).toEqual({
      "@type": "AggregateRating",
      ratingValue: pageAverage,
      reviewCount: 1,
      bestRating: 5,
      worstRating: 1,
    });
    expect(productNode?.["review"]).toEqual([
      expect.objectContaining({
        "@type": "Review",
        name: reviewTitle,
        reviewBody,
        inLanguage: "en",
        reviewRating: expect.objectContaining({ ratingValue: 4 }),
      }),
    ]);

    // (b) Listing card stars: poll the notebook's listing page until SWR revalidation serves its "(1)" rating.
    await expect
      .poll(
        async () => {
          await page.goto(pendingCard.path);
          const rating = page
            .locator('[data-slot="product-card"]')
            .filter({ has: page.locator(`a[href$="/products/${NOTEBOOK_HANDLE}"]`) })
            .locator('[data-slot="product-card-rating"]');
          if ((await rating.count()) === 0) return "";
          return (await rating.first().textContent()) ?? "";
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toContain("(1)");

    // (d) CMS page with testimonials block (source: "reviews") + D160 policy line.
    const slug = `m8-done-when-testimonials-${stamp}`;
    const createdPage = await api<{ doc: { id: number } }>(
      payloadToken,
      "POST",
      "/api/pages?locale=en",
      {
        title: `M8 Done When Testimonials ${stamp}`,
        slug,
        layout: [
          {
            blockType: "testimonials",
            variant: "standard",
            source: "reviews",
            heading: "Verified buyer praise",
            product: syncedNotebookId,
            minRating: 4,
            limit: 6,
          },
        ],
        _status: "published",
      },
    );
    cmsPageId = createdPage.doc.id;
    createdPageIds.add(cmsPageId);

    await expect
      .poll(
        async () => {
          const res = await fetch(`${base()}${PREFIX}/e2e-cms/${slug}`);
          return res.ok && (await res.text()).includes(reviewBody);
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toBe(true);
    await page.goto(`${PREFIX}/e2e-cms/${slug}`);
    await page.reload();
    await expect(page.locator('[data-slot="testimonials-section"]')).toContainText(reviewBody);
    await expect(page.locator('[data-slot="testimonials-policy"]')).toContainText(
      en.organisms.reviewsSection.policyNotice,
    );
  } finally {
    if (cmsPageId !== undefined) {
      await api(payloadToken, "DELETE", `/api/pages/${cmsPageId}`)
        .then(() => {
          createdPageIds.delete(cmsPageId!);
        })
        .catch(() => undefined);
    }
    if (reviewId !== undefined) {
      await rejectReview(reviewId);
      createdReviewIds.delete(reviewId);
      // Restore 0-review state on demo-dotted-notebook (PDP + listing) before subsequent specs run.
      await expect
        .poll(
          async () => {
            const pdpFresh = await freshWithinTwo(async () => {
              const pdpRes = await fetch(`${base()}${PREFIX}/products/${NOTEBOOK_HANDLE}`);
              if (!pdpRes.ok) return false;
              const pdpHtml = await pdpRes.text();
              return !pdpHtml.includes(reviewBody) && !pdpHtml.includes('"aggregateRating"');
            });
            if (pdpFresh === 0) return false;

            const listingFresh = await freshWithinTwo(async () => {
              const listingRes = await page.goto(listingCardPath);
              if (!listingRes?.ok()) return false;
              const cardRating = page
                .locator('[data-slot="product-card"]')
                .filter({ has: page.locator(`a[href$="/products/${NOTEBOOK_HANDLE}"]`) })
                .locator('[data-slot="product-card-rating"]');
              return (await cardRating.count()) === 0;
            });
            return listingFresh > 0;
          },
          { timeout: 60_000, intervals: [500] },
        )
        .toBe(true);
    }
  }
});

test("2. guest wishlist persists across reload, merges on sign-in, clears localStorage, and shows in Account tab", async ({
  browser,
  page,
}) => {
  const email = `m8-dw-wish-${stamp}@example.com`;
  const password = "M8-Wishlist-Pass-1!";

  const setupCtx = await browser.newContext();
  try {
    const setupPage = await setupCtx.newPage();
    await setupPage.goto(`${PREFIX}/register`);
    const regForm = setupPage.locator('[data-slot="auth-register-form"]');
    await regForm.locator('input[name="email"]').fill(email);
    await regForm.locator('input[name="password"]').fill(password);
    await regForm.locator('input[name="firstName"]').fill("Wish");
    await regForm.locator('input[name="lastName"]').fill("Guest");
    await regForm.getByRole("button", { name: en.templates.auth.register.submit }).click();
    await expect(setupPage).toHaveURL(new RegExp(`${PREFIX}/verify$`));
    await setupPage.goto(await mailedLink(email, "customer-verification"));
  } finally {
    await setupCtx.close();
  }

  // Save as a guest on /us/store.
  await page.goto(`${PREFIX}/store`);
  const firstCard = page.locator('[data-slot="product-card"]').first();
  const savedTitle = ((await firstCard.locator("h2, h3").first().textContent()) ?? "").trim();
  expect(savedTitle).not.toBe("");
  const firstHeart = firstCard.locator('[data-slot="wishlist-toggle-button"]');
  await expect(firstHeart).toBeVisible();
  await firstHeart.click();
  await expect(firstHeart).toHaveAttribute("aria-pressed", "true");

  // Reload confirms guest persistence.
  await page.reload();
  await expect(firstHeart).toHaveAttribute("aria-pressed", "true");
  const guestStored = await page.evaluate(() => window.localStorage.getItem("shopblok:wishlist"));
  expect(guestStored).not.toBeNull();

  // Sign in -> merges guest wishlist and clears localStorage["shopblok:wishlist"].
  await page.goto(`${PREFIX}/login`);
  const loginForm = page.locator('[data-slot="auth-login"]');
  await loginForm.locator('input[name="email"]').fill(email);
  await loginForm.locator('input[name="password"]').fill(password);
  await loginForm.getByRole("button", { name: en.templates.auth.login.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${PREFIX}/account$`));

  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem("shopblok:wishlist")), {
      timeout: 15_000,
    })
    .toBeNull();

  // Account Wishlist tab holds the saved product.
  await page.goto(`${PREFIX}/account/wishlist`);
  const items = page.locator('[data-slot="wishlist-item"]');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText(savedTitle);
});

test("3. three products compared with cookie banner open (unobstructed bars & Tabbed footer) -> /compare?ids=...", async ({
  browser,
}) => {
  const freshCtx = await browser.newContext();
  try {
    const page = await freshCtx.newPage();
    await page.goto(`${PREFIX}/store`);
    const banner = page.locator('[data-slot="cookie-consent"]');
    const tray = page.locator('[data-slot="compare-tray"]');
    await expect(banner).toBeVisible();

    const toggles = page.locator('[data-slot="compare-toggle-button"]');
    await expect(toggles.first()).toBeVisible();
    expect(await toggles.count()).toBeGreaterThanOrEqual(3);

    const chosenTitles: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const card = page.locator('[data-slot="product-card"]').nth(i);
      const title = ((await card.locator("h2, h3").first().textContent()) ?? "").trim();
      chosenTitles.push(title);
      await card.locator('[data-slot="compare-toggle-button"]').click();
    }

    await expect(banner).toBeVisible();
    await expect(tray).toBeVisible();

    const [bannerBox, trayBox] = await Promise.all([banner.boundingBox(), tray.boundingBox()]);
    expect(bannerBox).not.toBeNull();
    expect(trayBox).not.toBeNull();
    expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(bannerBox!.y + 2);

    await expectBarControlsUnobstructed(banner, tray, "cookie-consent");
    await expectBarControlsUnobstructed(tray, banner, "compare-tray");

    // Keyboard Tab to the footer's last link and verify activeElement is unobstructed (WCAG 2.4.11).
    const footerLinks = page.locator("footer a:visible");
    const linkCount = await footerLinks.count();
    expect(linkCount).toBeGreaterThanOrEqual(2);
    const lastFooterLink = footerLinks.last();
    await footerLinks.nth(Math.max(0, linkCount - 2)).focus();
    for (let step = 0; step < 5; step += 1) {
      await page.keyboard.press("Tab");
      const reachedLast = await lastFooterLink.evaluate((el) => document.activeElement === el);
      if (reachedLast) break;
    }
    await expect(lastFooterLink).toBeFocused();
    const activeOk = await lastFooterLink.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const trayEl = document.querySelector('[data-slot="compare-tray"]');
      const bannerEl = document.querySelector('[data-slot="cookie-consent"]');
      const trayTop = trayEl?.getBoundingClientRect().top ?? Infinity;
      const bannerTop = bannerEl?.getBoundingClientRect().top ?? Infinity;
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        bottom: rect.bottom,
        limit: Math.min(trayTop, bannerTop),
        unobstructed: top !== null && el.contains(top),
      };
    });
    expect(activeOk.bottom).toBeLessThanOrEqual(activeOk.limit + 2);
    expect(activeOk.unobstructed).toBe(true);

    // Navigate to /us/compare?ids=... and verify all 3 products appear.
    await page.locator('[data-slot="compare-tray-compare"]').click();
    await expect(page).toHaveURL(/\/us\/compare\?ids=/);
    await expect(page.locator('[data-slot="comparison-table"]')).toBeVisible();
    const colHeaders = page.locator('[data-slot="comparison-table"] thead th');
    await expect(colHeaders).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      await expect(colHeaders.nth(i)).toContainText(chosenTitles[i]!);
    }
  } finally {
    await freshCtx.close();
  }
});

test("4. feature switches off in Payload hide controls, stars, JSON-LD, express buttons, and 404 M8 routes", async ({
  page,
}) => {
  // Add an item to cart before switching express off so /us/cart renders its summary section.
  await page.goto(await variantPath(page, PREFIX, HOODIE_HANDLE));
  const box = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box"]');
  await expect(box.locator('[data-slot="buy-box-add"]')).not.toHaveAttribute("aria-disabled");
  await box.locator('[data-slot="buy-box-add"]').click();
  await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
  await page.keyboard.press("Escape");

  const beforeFeatures =
    (siteSettingsBefore?.["features"] as Record<string, unknown> | undefined) ?? {};

  try {
    globalsMutated = true;
    await Promise.all([
      publishGlobal(payloadToken, "site-settings", {
        features: { ...beforeFeatures, reviews: false, wishlist: false, compare: false },
      }),
      publishGlobal(payloadToken, "templates", {
        productPage: { express: false },
        cart: { express: false },
      }),
    ]);

    await expect
      .poll(
        async () =>
          (await freshWithinTwo(async () => {
            const [pdp, compare, wishlist, accountWishlist, reviewPage, reviewsPage2, store] =
              await Promise.all([
                fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}`),
                fetch(`${base()}${PREFIX}/compare`),
                fetch(`${base()}${PREFIX}/wishlist`),
                fetch(`${base()}${PREFIX}/account/wishlist`),
                fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}/review`),
                fetch(`${base()}${PREFIX}/products/${HOODIE_HANDLE}/reviews/2`),
                fetch(`${base()}${PREFIX}/store`),
              ]);
            if (
              compare.status !== 404 ||
              wishlist.status !== 404 ||
              accountWishlist.status !== 404 ||
              reviewsPage2.status !== 404 ||
              pdp.status !== 200 ||
              store.status !== 200
            ) {
              return false;
            }
            const [pdpHtml, reviewHtml, storeHtml] = await Promise.all([
              pdp.text(),
              reviewPage.text(),
              store.text(),
            ]);
            const reviewOff =
              reviewPage.status === 404 ||
              !reviewHtml.includes('data-slot="write-review-template"');
            return (
              reviewOff &&
              !pdpHtml.includes('data-slot="reviews-section"') &&
              !pdpHtml.includes('data-slot="express-checkout"') &&
              !pdpHtml.includes('data-slot="wishlist-toggle-button"') &&
              !pdpHtml.includes('data-slot="compare-toggle-button"') &&
              !pdpHtml.includes('data-slot="header-wishlist"') &&
              !pdpHtml.includes("comparePath") &&
              !storeHtml.includes('data-slot="header-wishlist"') &&
              !storeHtml.includes('data-slot="wishlist-toggle-button"') &&
              !storeHtml.includes('data-slot="compare-toggle-button"') &&
              !storeHtml.includes("comparePath")
            );
          })) > 0,
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(true);

    // PDP: no reviews section, no stars, no AggregateRating, no hearts, no compare, no header wishlist, no express.
    await page.goto(`${PREFIX}/products/${HOODIE_HANDLE}`);
    await expect(page.locator('[data-slot="reviews-section"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="buy-box"] [data-slot="buy-box-rating"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="wishlist-toggle-button"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="compare-toggle-button"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="header-wishlist"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="express-checkout"]')).toHaveCount(0);
    const [pdpNode] = jsonLdProducts(await page.content());
    expect(pdpNode).toBeDefined();
    expect(pdpNode?.["aggregateRating"]).toBeUndefined();
    expect(pdpNode?.["review"]).toBeUndefined();

    // Listing: wait for SWR revalidation on the hoodie's listing page, then assert no card stars,
    // no hearts, no compare toggles/tray, and no header wishlist.
    const cardHit = await findStoreCard(page, HOODIE_HANDLE);
    hoodieListingPath = cardHit.path;
    await expect
      .poll(
        async () =>
          (await freshWithinTwo(async () => {
            const response = await page.goto(hoodieListingPath);
            if (!response?.ok()) return false;
            const [ratings, wishlists, compares, tray, headerWishlist] = await Promise.all([
              page.locator('[data-slot="product-card-rating"]').count(),
              page.locator('[data-slot="wishlist-toggle-button"]').count(),
              page.locator('[data-slot="compare-toggle-button"]').count(),
              page.locator('[data-slot="compare-tray"]').count(),
              page.locator('[data-slot="header-wishlist"]').count(),
            ]);
            return (
              ratings === 0 &&
              wishlists === 0 &&
              compares === 0 &&
              tray === 0 &&
              headerWishlist === 0
            );
          })) > 0,
        { timeout: 60_000, intervals: [1_000] },
      )
      .toBe(true);
    await page.goto(hoodieListingPath);
    const hoodieCard = page
      .locator('[data-slot="product-card"]')
      .filter({ has: page.locator(`a[href$="/products/${HOODIE_HANDLE}"]`) });
    await expect(hoodieCard).toHaveCount(1);
    await expect(hoodieCard.locator('[data-slot="product-card-rating"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="wishlist-toggle-button"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="compare-toggle-button"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="compare-tray"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="header-wishlist"]')).toHaveCount(0);

    // Cart: no express checkout buttons.
    await page.goto(`${PREFIX}/cart`);
    await expect(page.locator('[data-slot="cart-express"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="express-checkout"]')).toHaveCount(0);

    // All five M8 routes answer 404 (or soft-404 not-found template on dynamic /review).
    for (const disabledPath of [
      `${PREFIX}/products/${HOODIE_HANDLE}/reviews/2`,
      `${PREFIX}/wishlist`,
      `${PREFIX}/account/wishlist`,
      `${PREFIX}/compare`,
    ]) {
      const response = await page.request.get(disabledPath);
      expect(response.status(), disabledPath).toBe(404);
    }
    const reviewRes = await page.goto(`${PREFIX}/products/${HOODIE_HANDLE}/review`);
    if (reviewRes?.status() !== 404) {
      await expect(page.locator('[data-slot="not-found-template"]:visible')).toHaveCount(1);
    }
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveCount(0);
  } finally {
    await restoreDefaults();
    globalsMutated = false;
  }
});

test.describe("with Stripe keys", () => {
  skipWithoutKeys(test, "stripe");
  test.describe.configure({ mode: "serial", timeout: 240_000 });

  test("5. Express Checkout pays with Link from cart and PDP buy now while shopper cart stays untouched", async ({
    page,
  }) => {
    await verifyExpressCheckoutDoneWhen(page);
  });
});
