import type { Page } from "@playwright/test";
import { appEnv } from "./support/app-env";
import { catalogs } from "./support/catalogs";
import { expect, test } from "./support/csp";
import { publishGlobal, snapshotGlobal, type GlobalData } from "./support/globals";
import { medusaAdminApi, medusaAdminToken, medusaUrl } from "./support/medusa-admin";
import {
  checkOut,
  mailedLink,
  orderIdOf,
  variantPath,
  withoutScripts,
  type Words,
} from "./support/purchase";
import { localStackOnly } from "./support/remote";
import { adminToken, base } from "./support/server";
import { signedForMedusa } from "./support/visitor";

localStackOnly(
  test,
  "uses Mailpit verification links, Payload globals/pages, and Medusa admin review APIs",
);

// M8 D158, D160, D162, D163, D170 (T124): customer review submission, order links, moderation,
// language-filtered featured testimonials, duplicate/non-buyer/guest-claim/rate-limit enforcement,
// and feature-flag 404.
test.describe.configure({ mode: "serial", timeout: 300_000 });

const DE_PREFIX = "/de";
const US_PREFIX = "/us";
const de = catalogs.de;
const FIRST_HANDLE = "demo-heritage-hoodie";
const SECOND_HANDLE = "demo-classic-tee";
const DE_ADDRESS = {
  firstName: "Erika",
  lastName: "Mustermann",
  address1: "Unter den Linden 1",
  city: "Berlin",
  postalCode: "10117",
};

async function api<T = { doc: { id: number } }>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${base()}${path}`, {
    method,
    headers: {
      authorization: `JWT ${token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.status, `${method} ${path}: ${await response.clone().text()}`).toBeLessThan(300);
  return (await response.json()) as T;
}

async function addProduct(
  page: Page,
  prefix: string,
  handle: string,
  expectedCartCount: number,
): Promise<void> {
  await page.goto(await variantPath(page, prefix, handle));
  const box = page.locator('[data-slot="buy-box-island"] [data-slot="buy-box"]');
  await expect(box.locator('[data-slot="buy-box-add"]')).not.toHaveAttribute("aria-disabled");
  await box.locator('[data-slot="buy-box-add"]').click();
  await expect(page.locator('[data-slot="quick-cart"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('header [data-slot="cart-badge"]')).toHaveText(
    String(expectedCartCount),
  );
}

async function signIn(
  page: Page,
  email: string,
  password: string,
  { prefix = DE_PREFIX, words = de }: { prefix?: string; words?: Words } = {},
): Promise<void> {
  const form = page.locator('[data-slot="auth-login"]');
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.getByRole("button", { name: words.templates.auth.login.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${prefix}/account$`));
}

async function newCustomer(
  page: Page,
  email: string,
  password: string,
  firstName: string,
  { prefix = DE_PREFIX, words = de }: { prefix?: string; words?: Words } = {},
): Promise<void> {
  const copy = words.templates.auth;
  await page.goto(`${prefix}/register`);
  const form = page.locator('[data-slot="auth-register-form"]');
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator('input[name="firstName"]').fill(firstName);
  await form.locator('input[name="lastName"]').fill("Kunde");
  await form.getByRole("button", { name: copy.register.submit }).click();
  await expect(page).toHaveURL(new RegExp(`${prefix}/verify$`));
  await page.goto(await mailedLink(email, "customer-verification"));
  await expect(page.locator('[data-slot="auth-notice"]')).toHaveText(copy.login.notices.verified);
  await signIn(page, email, password, { prefix, words });
}

async function submitReviewFormOnPage(
  page: Page,
  { rating, title, body }: { rating: number; title: string; body: string },
): Promise<void> {
  const form = page.locator('[data-slot="review-form"]');
  await expect(form).toBeVisible();
  await form.locator(`input[name="rating"][value="${rating}"]`).check({ force: true });
  await form.locator('input[name="title"]').fill(title);
  await form.locator('textarea[name="body"]').fill(body);
  await form.locator('button[type="submit"]').click();
}

async function productIdOf(admin: string, handle: string): Promise<string> {
  const data = await medusaAdminApi<{ products: { id: string; handle: string }[] }>(
    medusaUrl(),
    admin,
    "GET",
    `/admin/products?handle=${encodeURIComponent(handle)}&limit=1`,
  );
  const id = data.products[0]?.id;
  expect(id, `product ${handle}`).toBeTruthy();
  return id as string;
}

async function findCustomerReview(
  admin: string,
  productId: string,
  bodySnippet: string,
): Promise<{ id: string; customer_id: string; status: string; featured: boolean } | undefined> {
  const data = await medusaAdminApi<{
    reviews: { id: string; customer_id: string; body: string; status: string; featured: boolean }[];
  }>(
    medusaUrl(),
    admin,
    "GET",
    `/admin/reviews?product_id=${encodeURIComponent(productId)}&limit=50`,
  );
  return data.reviews.find((review) => review.body.includes(bodySnippet));
}

async function countCustomerReviews(
  admin: string,
  productId: string,
  customerId: string,
): Promise<number> {
  const data = await medusaAdminApi<{
    reviews: { id: string; customer_id: string }[];
  }>(
    medusaUrl(),
    admin,
    "GET",
    `/admin/reviews?product_id=${encodeURIComponent(productId)}&limit=50`,
  );
  return data.reviews.filter((review) => review.customer_id === customerId).length;
}

async function rejectAdminReview(admin: string, id: string): Promise<void> {
  const response = await fetch(`${medusaUrl()}/admin/reviews/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { authorization: `Bearer ${admin}`, "content-type": "application/json" },
    body: JSON.stringify({ status: "rejected", featured: false }),
  });
  if (response.status >= 400 && response.status !== 404) {
    throw new Error(`POST /admin/reviews/${id} reject failed (${response.status})`);
  }
}

test.describe("writing a review and testimonials from reviews (T124)", () => {
  const stamp = Date.now();
  const buyer = { email: `t124-buyer-${stamp}@example.com`, password: "buyer-pass-1" };
  const guestBuyer = { email: `t124-guest-${stamp}@example.com`, password: "guest-pass-2" };

  let payloadToken = "";
  let medusaToken = "";
  let siteBefore: GlobalData | undefined;
  let cmsPageId: number | undefined;
  let hoodieId = "";
  let teeId = "";
  let orderId = "";
  const createdReviewIds = new Set<string>();

  const cmsDeSlug = `t124-testimonials-de-${stamp}`;
  const cmsEnSlug = `t124-testimonials-en-${stamp}`;
  const hoodieBody = `Sehr warmer Hoodie, stabil genaeht (${stamp}) und faellt genau passend aus.`;
  const teeBody = `Angenehme schwere Bio-Baumwolle (${stamp}), sitzt locker und bleibt in Form.`;

  test.beforeAll(async () => {
    [payloadToken, medusaToken] = await Promise.all([adminToken(), medusaAdminToken()]);
    siteBefore = await snapshotGlobal(payloadToken, "site-settings");
    [hoodieId, teeId] = await Promise.all([
      productIdOf(medusaToken, FIRST_HANDLE),
      productIdOf(medusaToken, SECOND_HANDLE),
    ]);
  });

  test.afterAll(async () => {
    for (const id of createdReviewIds) {
      await rejectAdminReview(medusaToken, id).catch(() => undefined);
    }
    if (cmsPageId !== undefined) {
      await api(payloadToken, "DELETE", `/api/pages/${cmsPageId}`).catch(() => undefined);
    }
    if (siteBefore !== undefined) {
      const beforeFeatures = (siteBefore["features"] as Record<string, unknown> | undefined) ?? {};
      await publishGlobal(payloadToken, "site-settings", {
        features: { reviews: true, ...beforeFeatures },
      }).catch(() => undefined);
    }
  });

  test("enforces buyer ownership, supports JS & no-JS submit, prevents second review, approves/features to PDP & language-matched testimonials, and deletes own review", async ({
    browser,
    context,
    page,
  }) => {
    // 1. Signed-out visitor sees signed-out screen with ?next= login link.
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "signed-out",
    );
    const loginHref = await page.locator('[data-slot="write-review-login"]').getAttribute("href");
    expect(loginHref).toContain(`${DE_PREFIX}/login?next=`);
    expect(decodeURIComponent(loginHref ?? "")).toContain(
      `${DE_PREFIX}/products/${FIRST_HANDLE}/review`,
    );

    // 2. Signed-in non-buyer sees "not-bought" with orders + lookup links, and direct POST is 403.
    await newCustomer(page, buyer.email, buyer.password, "Lena");
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "not-bought",
    );
    await expect(page.locator('[data-slot="write-review-orders"]')).toHaveAttribute(
      "href",
      `${DE_PREFIX}/account/orders`,
    );
    await expect(page.locator('[data-slot="write-review-lookup"]')).toHaveAttribute(
      "href",
      `${DE_PREFIX}/order/lookup`,
    );

    const jwt = (await context.cookies()).find((c) => c.name === "_medusa_jwt")?.value ?? "";
    expect(jwt).not.toBe("");
    const nonBuyerPost = await fetch(`${medusaUrl()}/store/customers/me/reviews`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-publishable-api-key": appEnv("storefront", "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY"),
        "content-type": "application/json",
        ...signedForMedusa("POST", "/store/customers/me/reviews"),
      },
      body: JSON.stringify({
        product_id: hoodieId,
        rating: 5,
        title: "Not bought",
        body: "Attempting a review before purchasing this product at all.",
        language: "de",
      }),
    });
    expect(nonBuyerPost.status).toBe(403);

    // 3. Buy both demo-heritage-hoodie and demo-classic-tee in one /de order.
    await addProduct(page, DE_PREFIX, FIRST_HANDLE, 1);
    await addProduct(page, DE_PREFIX, SECOND_HANDLE, 2);
    await page.goto(`${DE_PREFIX}/checkout/contact`);
    const receiptPath = await checkOut(page, {
      words: de,
      email: buyer.email,
      address: DE_ADDRESS,
    });
    orderId = orderIdOf(receiptPath);
    expect(orderId).not.toBe("");

    // 4. Order detail page shows "Write a review" for both lines.
    await page.goto(`${DE_PREFIX}/account/orders/${orderId}`);
    const orderReviewLinks = page.locator('[data-slot="order-line-review"]');
    await expect(orderReviewLinks).toHaveCount(2);
    const linkHrefs = await orderReviewLinks.evaluateAll((els) =>
      els.map((el) => el.getAttribute("href")),
    );
    expect(linkHrefs).toEqual(
      expect.arrayContaining([
        `${DE_PREFIX}/products/${FIRST_HANDLE}/review`,
        `${DE_PREFIX}/products/${SECOND_HANDLE}/review`,
      ]),
    );

    // 5. Open two tabs holding the review form for product 1 before submitting (tests 409 second-review guard).
    const duplicateTab = await context.newPage();
    await duplicateTab.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(duplicateTab.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "form",
    );

    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "form",
    );

    // D32: verify 44x44 touch target on star rating radio controls.
    const starBox = await page.locator('[data-slot="rating-input-star"]').first().boundingBox();
    expect(starBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(starBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Submit 4-star review with JS enabled -> thanks screen (?sent=1).
    await submitReviewFormOnPage(page, {
      rating: 4,
      title: "Toller Alltagshoodie",
      body: hoodieBody,
    });
    await expect(page).toHaveURL(
      new RegExp(`${DE_PREFIX}/products/${FIRST_HANDLE}/review\\?sent=1$`),
    );
    await expect(page.locator('[data-slot="write-review-thanks"]')).toBeVisible();

    // 6. Revisiting without ?sent=1 shows own pending review (no edit form, delete button present).
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "own-review",
    );
    await expect(page.locator('[data-slot="write-review-status"]')).toHaveAttribute(
      "data-status",
      "pending",
    );
    await expect(page.locator('[data-slot="write-review-delete"]')).toBeVisible();
    await expect(page.locator('[data-slot="review-form"]')).toHaveCount(0);

    // Submitting from the second pre-opened tab MUST be refused by the duplicate check.
    await submitReviewFormOnPage(duplicateTab, {
      rating: 5,
      title: "Zweite Bewertung",
      body: "Dieser zweite Versuch muss abgelehnt werden, da bereits eine Bewertung existiert.",
    });
    await expect(duplicateTab).not.toHaveURL(/\?sent=1$/);
    await expect(duplicateTab.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "own-review",
    );
    await expect(duplicateTab.locator('[data-slot="write-review-error"]')).toHaveText(
      de.organisms.reviewForm.formErrors.duplicate,
    );
    await duplicateTab.close();

    const firstReview = await findCustomerReview(medusaToken, hoodieId, hoodieBody);
    expect(firstReview).toBeDefined();
    createdReviewIds.add(firstReview!.id);
    expect(await countCustomerReviews(medusaToken, hoodieId, firstReview!.customer_id)).toBe(1);

    // 7. Write review for product 2 WITHOUT JavaScript using stored session cookies.
    const noJsContext = await withoutScripts(browser, context);
    try {
      const noJsPage = await noJsContext.newPage();
      await noJsPage.goto(`${DE_PREFIX}/products/${SECOND_HANDLE}/review`);
      await expect(noJsPage.locator('[data-slot="write-review-template"]')).toHaveAttribute(
        "data-screen",
        "form",
      );
      await submitReviewFormOnPage(noJsPage, {
        rating: 5,
        title: "Perfektes Shirt",
        body: teeBody,
      });
      await expect(noJsPage).toHaveURL(
        new RegExp(`${DE_PREFIX}/products/${SECOND_HANDLE}/review\\?sent=1$`),
      );
      await expect(noJsPage.locator('[data-slot="write-review-thanks"]')).toBeVisible();
    } finally {
      await noJsContext.close();
    }

    const secondReview = await findCustomerReview(medusaToken, teeId, teeBody);
    expect(secondReview).toBeDefined();
    createdReviewIds.add(secondReview!.id);

    // Pending reviews do NOT show on the public PDP yet.
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}`);
    await expect(page.locator('[data-slot="reviews-section"]')).not.toContainText(hoodieBody);

    // 8. Approve review 1 (not featured) and approve + feature review 2.
    await medusaAdminApi(
      medusaToken ? medusaUrl() : "",
      medusaToken,
      "POST",
      `/admin/reviews/${firstReview!.id}`,
      {
        status: "approved",
        featured: false,
      },
    );
    await medusaAdminApi(medusaUrl(), medusaToken, "POST", `/admin/reviews/${secondReview!.id}`, {
      status: "approved",
      featured: true,
    });

    // Own review screen now reflects "approved".
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-status"]')).toHaveAttribute(
      "data-status",
      "approved",
    );

    // Poll PDP until revalidation shows review 1 on /de and on /us ("Written in German" + lang="de").
    // Fetch directly first so Chromium's HTTP cache does not mask Next's SWR revalidation.
    await expect
      .poll(
        async () => {
          const res = await fetch(`${base()}${DE_PREFIX}/products/${FIRST_HANDLE}`);
          return res.ok ? await res.text() : "";
        },
        { timeout: 30_000 },
      )
      .toContain(hoodieBody);
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}`);
    await page.reload();
    await expect(page.locator('[data-slot="reviews-section"]')).toContainText(hoodieBody);

    await expect
      .poll(
        async () => {
          const res = await fetch(`${base()}${US_PREFIX}/products/${FIRST_HANDLE}`);
          return res.ok ? await res.text() : "";
        },
        { timeout: 30_000 },
      )
      .toContain(hoodieBody);
    await page.goto(`${US_PREFIX}/products/${FIRST_HANDLE}`);
    await page.reload();
    const usReviewItem = page.locator('[data-slot="review-item"]', { hasText: hoodieBody });
    await expect(usReviewItem).toBeVisible();
    await expect(usReviewItem.locator('[lang="de"]').first()).toBeVisible();
    await expect(usReviewItem).toContainText("Written in German");

    // 9. Publish CMS page with testimonials (source: "reviews") in de and en:
    // German review 2 appears on /de and NOT on /us (US keeps English reviews only).
    const createdPage = await api(payloadToken, "POST", "/api/pages?locale=en", {
      title: `T124 Testimonials EN ${stamp}`,
      slug: cmsEnSlug,
      layout: [
        {
          variant: "standard",
          blockType: "testimonials",
          source: "reviews",
          heading: "Verified customer reviews",
          minRating: 4,
          limit: 12,
        },
      ],
      _status: "published",
    });
    cmsPageId = createdPage.doc.id;
    const saved = (await api(payloadToken, "GET", `/api/pages/${cmsPageId}?locale=en&depth=0`)) as {
      layout: unknown[];
    };
    await api(payloadToken, "PATCH", `/api/pages/${cmsPageId}?locale=de`, {
      title: `T124 Testimonials DE ${stamp}`,
      slug: cmsDeSlug,
      layout: saved.layout,
      _status: "published",
    });

    await expect
      .poll(
        async () => {
          const res = await fetch(`${base()}${DE_PREFIX}/e2e-cms/${cmsDeSlug}`);
          return res.ok ? await res.text() : "";
        },
        { timeout: 30_000 },
      )
      .toContain(teeBody);
    await page.goto(`${DE_PREFIX}/e2e-cms/${cmsDeSlug}`);
    await page.reload();
    await expect(page.locator('[data-slot="testimonials-section"]')).toContainText(teeBody);
    await expect(page.locator('[data-slot="testimonials-policy"]')).toBeVisible();

    await page.goto(`${US_PREFIX}/e2e-cms/${cmsEnSlug}`);
    await expect(page.locator('[data-slot="testimonials-section"]')).not.toContainText(teeBody);

    // 10. Delete own review -> ?deleted=1 notice, form returns, and approved review leaves PDP.
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await page.locator('[data-slot="write-review-delete"]').click();
    await expect(page).toHaveURL(
      new RegExp(`${DE_PREFIX}/products/${FIRST_HANDLE}/review\\?deleted=1$`),
    );
    await expect(page.locator('[data-slot="write-review-deleted"]')).toBeVisible();
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "form",
    );
    createdReviewIds.delete(firstReview!.id);

    await expect
      .poll(
        async () => {
          const [deRes, usRes] = await Promise.all([
            fetch(`${base()}${DE_PREFIX}/products/${FIRST_HANDLE}`),
            fetch(`${base()}${US_PREFIX}/products/${FIRST_HANDLE}`),
          ]);
          if (!deRes.ok || !usRes.ok) return false;
          const [deHtml, usHtml] = await Promise.all([deRes.text(), usRes.text()]);
          return !deHtml.includes(hoodieBody) && !usHtml.includes(hoodieBody);
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}`);
    await page.reload();
    await expect(page.locator('[data-slot="reviews-section"]')).not.toContainText(hoodieBody);
    await page.goto(`${US_PREFIX}/products/${FIRST_HANDLE}`);
    await page.reload();
    await expect(page.locator('[data-slot="reviews-section"]')).not.toContainText(hoodieBody);
  });

  test("refuses review for guest order before /order/lookup claim, accepts after claim, and enforces D170 daily customer rate limit", async ({
    browser,
    page,
  }) => {
    // 1. Place guest order using guestBuyer's email in a clean incognito context.
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    await addProduct(guestPage, DE_PREFIX, FIRST_HANDLE, 1);
    await guestPage.goto(`${DE_PREFIX}/checkout/contact`);
    await checkOut(guestPage, { words: de, email: guestBuyer.email, address: DE_ADDRESS });
    const rawNumber = await guestPage
      .locator('[data-slot="order-confirmation-number"]:visible')
      .innerText();
    const guestOrderNumber = /\d+/.exec(rawNumber)?.[0] ?? "";
    expect(guestOrderNumber).not.toBe("");
    await guestContext.close();

    // 2. Register & sign in as guestBuyer: before claiming, /review shows "not-bought".
    await newCustomer(page, guestBuyer.email, guestBuyer.password, "Max");
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
      "data-screen",
      "not-bought",
    );

    // 3. Claim guest order via /de/order/lookup and verification link.
    await page.goto(`${DE_PREFIX}/order/lookup`);
    const lookupForm = page.locator('[data-slot="order-lookup-form"]');
    await lookupForm.locator('input[name="number"]').fill(guestOrderNumber);
    await lookupForm.locator('input[name="email"]').fill(guestBuyer.email);
    await lookupForm.getByRole("button").click();
    await expect(page.locator('[data-slot="order-lookup-sent"]')).toBeVisible();

    const transferContext = await browser.newContext();
    const transferPage = await transferContext.newPage();
    await transferPage.goto(await mailedLink(guestBuyer.email, "order-transfer-request"));
    await transferPage
      .locator('[data-slot="order-transfer-form"]')
      .getByRole("button", { name: de.templates.orderLookup.transfer.accept })
      .click();
    await expect(transferPage.locator('[data-slot="order-transfer-done"]')).toHaveText(
      de.templates.orderLookup.done.accepted,
    );
    await transferContext.close();

    // 4. After claim, /review shows the form, and 5 submits (+ deletes) succeed; the 6th hits D170 429.
    for (let attempt = 1; attempt <= 5; attempt++) {
      await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
      await expect(page.locator('[data-slot="write-review-template"]')).toHaveAttribute(
        "data-screen",
        "form",
      );
      await submitReviewFormOnPage(page, {
        rating: 5,
        title: `Versuch ${attempt}`,
        body: `Guter Stoff und angenehme Passform bei Bestellung ${attempt} (${stamp}).`,
      });
      await expect(page).toHaveURL(
        new RegExp(`${DE_PREFIX}/products/${FIRST_HANDLE}/review\\?sent=1$`),
      );
      await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
      await page.locator('[data-slot="write-review-delete"]').click();
      await expect(page).toHaveURL(
        new RegExp(`${DE_PREFIX}/products/${FIRST_HANDLE}/review\\?deleted=1$`),
      );
    }

    // 6th write in 24h is refused with localized D170 rate-limit error.
    await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
    await submitReviewFormOnPage(page, {
      rating: 4,
      title: "Sechster Versuch",
      body: `Dieser sechste Versuch am selben Tag muss das Limit ausloesen (${stamp}).`,
    });
    await expect(page).not.toHaveURL(/\?sent=1$/);
    await expect(page.locator('[data-slot="review-form-error"]')).toContainText(
      de.organisms.reviewForm.formErrors["too-many"].replace(/\{[^}]+\}.*/, "").trim(),
    );
  });

  test("returns 404 on /review and hides order write-review links when features.reviews is off (D167)", async ({
    page,
  }) => {
    expect(orderId).not.toBe("");
    const beforeFeatures = (siteBefore?.["features"] as Record<string, unknown> | undefined) ?? {};
    await publishGlobal(payloadToken, "site-settings", {
      features: { ...beforeFeatures, reviews: false },
    });
    try {
      await expect
        .poll(
          async () => {
            const response = await fetch(`${base()}${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
            if (response.status === 404) return true;
            return !(await response.text()).includes('data-slot="write-review-template"');
          },
          { timeout: 30_000 },
        )
        .toBe(true);
      await page.goto(`${DE_PREFIX}/products/${FIRST_HANDLE}/review`);
      await expect(page.locator('[data-slot="not-found-template"]:visible')).toHaveCount(1);
      await expect(page.locator('[data-slot="write-review-template"]')).toHaveCount(0);

      await page.goto(`${DE_PREFIX}/login`);
      await signIn(page, buyer.email, buyer.password);
      await expect
        .poll(
          async () => {
            await page.goto(`${DE_PREFIX}/account/orders/${orderId}`);
            await page.reload();
            await expect(page.locator('[data-slot="order-summary"]:visible')).toBeVisible();
            return await page.locator('[data-slot="order-line-review"]').count();
          },
          { timeout: 30_000 },
        )
        .toBe(0);
    } finally {
      await publishGlobal(payloadToken, "site-settings", {
        features: { reviews: true, ...beforeFeatures },
      });
      await expect
        .poll(
          async () => {
            const [reviewRes, usPdpRes, elPdpRes] = await Promise.all([
              fetch(`${base()}${DE_PREFIX}/products/${FIRST_HANDLE}/review`),
              fetch(`${base()}${US_PREFIX}/products/${FIRST_HANDLE}`),
              fetch(`${base()}/products/${FIRST_HANDLE}`),
            ]);
            if (reviewRes.status !== 200 || usPdpRes.status !== 200 || elPdpRes.status !== 200) {
              return false;
            }
            const [reviewHtml, usHtml, elHtml] = await Promise.all([
              reviewRes.text(),
              usPdpRes.text(),
              elPdpRes.text(),
            ]);
            return (
              reviewHtml.includes('data-slot="write-review-template"') &&
              usHtml.includes('data-slot="reviews-section"') &&
              !usHtml.includes(hoodieBody) &&
              elHtml.includes('data-slot="reviews-section"')
            );
          },
          { timeout: 30_000 },
        )
        .toBe(true);
    }
  });
});
