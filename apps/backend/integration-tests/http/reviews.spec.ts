/**
 * M8 D157–D159, D170 (T120): customer product reviews in Medusa.
 *
 * Covers:
 * - 401 without customer/admin session;
 * - 403 for non-buyers, canceled orders, and draft orders;
 * - accepted & verified purchase when holding another variant of the same product;
 * - 409 duplicate active review;
 * - `GET /store/customers/me/reviews?product_id=...` (`bought` and own review);
 * - pending reviews excluded from all store reads and summary;
 * - approved reviews listed newest-first (6/page), summary (2-decimal average + 5-row 5→1
 *   distribution), `GET /store/reviews/ratings`, and `GET /store/reviews` featured filters
 *   (product, category, collection, min_rating, language, limit <= 12);
 * - `DELETE /store/customers/me/reviews/:id` (404 for another's, soft delete allows rewrite);
 * - `customer.deleted` and `product.deleted` cascade + summary update;
 * - `shopblok.review.changed` revalidates `product:<handle>` + `reviews` with `expire: "max"`;
 * - D170 `review-write` 6th write in a day refused with `429` and `Retry-After`;
 * - zero `email` or `customer_id` leaked in any store response;
 * - seeded demo reviews (`SEED_DEMO`) every reviewer passes the purchase check and stable counts.
 *
 * Run (the compose stack up, from the repo root):
 *
 *   pnpm --filter @shopblok/backend test:integration:http reviews.spec
 */
import { createServer, type Server } from "node:http";

import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, generateJwtToken, Modules } from "@medusajs/framework/utils";
import {
  cancelOrderWorkflow,
  createCustomersWorkflow,
  createOrderWorkflow,
  deleteCustomersWorkflow,
  deleteProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";

import { Limiter, setProcessLimiter } from "../../src/lib/rate-limit/limiter";
import { clientHeader } from "../../src/lib/rate-limit/signature";
import { MemoryStore } from "../../src/lib/rate-limit/store";
import { hasPurchasedProduct, type OrderForPurchaseCheck } from "../../src/lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../src/modules/reviews";
import { DEMO_REVIEWS } from "../../src/scripts/lib/demo-reviews";
import seedDemoCatalog from "../../src/scripts/seed-demo-catalog";
import {
  LINEN_SHIRT,
  SHIRTS_CATEGORY,
  WOOL_SWEATER,
  createCategory,
  createCollection,
  createProduct,
  seedStore,
  until,
} from "./search-locale.fixtures";

jest.setTimeout(240_000);

const SIGNING_SECRET = "integration-test-reviews-signing-secret-0123456789";
const REVALIDATE_PORT = 39874;
const REVALIDATE_SECRET = "test-reviews-revalidate-secret";
process.env.STOREFRONT_SIGNING_SECRET = SIGNING_SECRET;
process.env.STOREFRONT_URL = `http://127.0.0.1:${REVALIDATE_PORT}`;
process.env.REVALIDATE_SECRET = REVALIDATE_SECRET;

type RevalidateBatch = { tags: string[]; expire: 0 | "max" };

class FakeStorefront {
  posts: RevalidateBatch[] = [];
  private server: Server | undefined;

  async start() {
    this.server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        if (req.method === "POST" && req.url === "/api/revalidate") {
          this.posts.push(JSON.parse(body) as RevalidateBatch);
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end("{}");
      });
    });
    await new Promise<void>((resolve) =>
      this.server!.listen(REVALIDATE_PORT, "127.0.0.1", resolve),
    );
  }

  stop() {
    return new Promise<void>((resolve) =>
      this.server ? this.server.close(() => resolve()) : resolve(),
    );
  }
}

const fakeStorefront = new FakeStorefront();
beforeAll(() => fakeStorefront.start());
afterAll(() => fakeStorefront.stop());

const anyStatus = { validateStatus: () => true };

function assertNoPii(payload: unknown): void {
  if (Array.isArray(payload)) {
    for (const item of payload) assertNoPii(item);
    return;
  }
  if (payload !== null && typeof payload === "object") {
    for (const [key, value] of Object.entries(payload)) {
      expect(key).not.toBe("customer_id");
      expect(key).not.toBe("email");
      assertNoPii(value);
    }
  }
}

async function createCustomerWithToken(
  container: MedusaContainer,
  email: string,
  firstName: string,
  lastName: string,
): Promise<{ id: string; token: string }> {
  const { result } = await createCustomersWorkflow(container).run({
    input: {
      customersData: [{ email, first_name: firstName, last_name: lastName }],
    },
  });
  const customer = result[0]!;
  const auth = container.resolve(Modules.AUTH);
  const identity = await auth.createAuthIdentities({
    provider_identities: [{ provider: "emailpass", entity_id: email }],
    app_metadata: { customer_id: customer.id },
  });
  const { http } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig;
  const token = generateJwtToken(
    {
      actor_id: customer.id,
      actor_type: "customer",
      auth_identity_id: identity.id,
      app_metadata: { customer_id: customer.id },
    },
    { secret: http.jwtSecret, expiresIn: "1h" },
  );
  return { id: customer.id, token };
}

async function createAdminToken(container: MedusaContainer): Promise<string> {
  const users = container.resolve(Modules.USER);
  const auth = container.resolve(Modules.AUTH);
  const user = await users.createUsers({ email: `reviews-admin-${Date.now()}@example.com` });
  const identity = await auth.createAuthIdentities({
    provider_identities: [{ provider: "emailpass", entity_id: user.email }],
    app_metadata: { user_id: user.id },
  });
  const { http } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig;
  return generateJwtToken(
    { actor_id: user.id, actor_type: "user", auth_identity_id: identity.id, app_metadata: {} },
    { secret: http.jwtSecret, expiresIn: "1h" },
  );
}

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("T120: reviews in Medusa", () => {
      let storeHeaders: Record<string, string>;
      let salesChannelId: string;
      let regionId: string;
      let adminToken: string;

      const signed = (address: string, method: string, path: string) => ({
        "x-shopblok-client": clientHeader(SIGNING_SECRET, {
          address,
          time: Math.floor(Date.now() / 1000),
          method,
          path,
        }),
      });

      const asStore = (token?: string, extraHeaders: Record<string, string> = {}) => ({
        headers: {
          ...storeHeaders,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...extraHeaders,
        },
        ...anyStatus,
      });

      const asAdmin = () => ({
        headers: { authorization: `Bearer ${adminToken}` },
        ...anyStatus,
      });

      beforeEach(async () => {
        setProcessLimiter(new Limiter(new MemoryStore()));
        const container = getContainer();
        const seeded = await seedStore(container);
        salesChannelId = seeded.salesChannelId;
        regionId = seeded.regionId;
        storeHeaders = { "x-publishable-api-key": seeded.publishableKey };
        adminToken = await createAdminToken(container);
      });

      afterAll(() => {
        setProcessLimiter(undefined);
      });

      async function placeOrderForVariant(
        container: MedusaContainer,
        customerId: string,
        email: string,
        variantId: string,
        options: { isDraft?: boolean; canceled?: boolean } = {},
      ) {
        const orders = container.resolve(Modules.ORDER);
        if (options.isDraft) {
          return orders.createOrders({
            region_id: regionId,
            customer_id: customerId,
            email,
            currency_code: "eur",
            sales_channel_id: salesChannelId,
            status: "draft",
            is_draft_order: true,
            items: [{ variant_id: variantId, title: "Draft Item", quantity: 1, unit_price: 25 }],
            shipping_address: {
              first_name: "Draft",
              last_name: "Buyer",
              address_1: "Main 1",
              city: "Nicosia",
              country_code: "cy",
              postal_code: "1000",
            },
          } as Parameters<typeof orders.createOrders>[0]);
        }

        const { result: order } = await createOrderWorkflow(container).run({
          input: {
            region_id: regionId,
            customer_id: customerId,
            email,
            currency_code: "eur",
            sales_channel_id: salesChannelId,
            status: options.canceled ? "pending" : "completed",
            items: [{ variant_id: variantId, title: "Item", quantity: 1, unit_price: 25 }],
            shipping_address: {
              first_name: "Real",
              last_name: "Buyer",
              address_1: "Main 1",
              city: "Nicosia",
              country_code: "cy",
              postal_code: "1000",
            },
          },
        });
        if (options.canceled) {
          await cancelOrderWorkflow(container).run({
            input: { order_id: order.id },
          });
        }
        return order;
      }

      it("enforces authentication on customer and admin review routes", async () => {
        expect(
          (await api.get("/store/customers/me/reviews?product_id=prod_1", asStore())).status,
        ).toBe(401);
        expect(
          (
            await api.post(
              "/store/customers/me/reviews",
              {
                product_id: "prod_1",
                rating: 5,
                body: "This is long enough for validation.",
              },
              asStore(),
            )
          ).status,
        ).toBe(401);
        expect((await api.delete("/store/customers/me/reviews/rev_1", asStore())).status).toBe(401);
        expect((await api.get("/admin/reviews", anyStatus)).status).toBe(401);
        expect(
          (await api.post("/admin/reviews/rev_1", { status: "approved" }, anyStatus)).status,
        ).toBe(401);
        expect(
          (
            await api.post(
              "/admin/reviews/batch",
              { ids: ["rev_1"], status: "approved" },
              anyStatus,
            )
          ).status,
        ).toBe(401);
      });

      it("enforces verified purchase (403 for non-buyer/canceled/draft), variant acceptance, 409 duplicate, and no PII", async () => {
        const container = getContainer();
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "rev-shirts");
        const collectionId = await createCollection(container, "Rev Basics");
        const productId = await createProduct(
          container,
          {
            salesChannelId,
            shippingProfileId: (await query.graph({ entity: "shipping_profile", fields: ["id"] }))
              .data[0]!.id,
            publishableKey: "",
            regionId,
          },
          { handle: "rev-linen-shirt", text: LINEN_SHIRT, categoryId, collectionId },
        );
        const { data: variants } = await query.graph({
          entity: "product_variant",
          fields: ["id"],
          filters: { product_id: productId },
        });
        const variantB = variants[1]!.id;

        const nonBuyer = await createCustomerWithToken(
          container,
          "nobuy@example.com",
          "No",
          "Buyer",
        );
        const canceledBuyer = await createCustomerWithToken(
          container,
          "canceled@example.com",
          "Canceled",
          "Buyer",
        );
        const draftBuyer = await createCustomerWithToken(
          container,
          "draft@example.com",
          "Draft",
          "Buyer",
        );
        const realBuyer = await createCustomerWithToken(
          container,
          "maria.katsou@example.com",
          "Maria",
          "Katsou",
        );

        await placeOrderForVariant(container, canceledBuyer.id, "canceled@example.com", variantB, {
          canceled: true,
        });
        await placeOrderForVariant(container, draftBuyer.id, "draft@example.com", variantB, {
          isDraft: true,
        });
        await placeOrderForVariant(container, realBuyer.id, "maria.katsou@example.com", variantB);

        const bodyText = "Breathable linen shirt, fits true to size and washes cleanly.";

        for (const token of [nonBuyer.token, canceledBuyer.token, draftBuyer.token]) {
          const own = await api.get(
            `/store/customers/me/reviews?product_id=${productId}`,
            asStore(token),
          );
          expect(own.status).toBe(200);
          expect(own.data).toEqual({ review: null, bought: false });
          assertNoPii(own.data);

          const res = await api.post(
            "/store/customers/me/reviews",
            { product_id: productId, rating: 5, title: "Great", body: bodyText, language: "en" },
            asStore(token, signed("198.51.100.10", "POST", "/store/customers/me/reviews")),
          );
          expect(res.status).toBe(403);
          expect(res.data.message).toBe("Only customers who bought this product can review it.");
        }

        // Real buyer bought variantB -> accepted, pending, verified, First L., no PII.
        const ownBefore = await api.get(
          `/store/customers/me/reviews?product_id=${productId}`,
          asStore(realBuyer.token),
        );
        expect(ownBefore.status).toBe(200);
        expect(ownBefore.data).toEqual({ review: null, bought: true });

        const created = await api.post(
          "/store/customers/me/reviews",
          {
            product_id: productId,
            rating: 5,
            title: "Breathable fabric",
            body: bodyText,
            language: "en",
          },
          asStore(realBuyer.token, signed("198.51.100.11", "POST", "/store/customers/me/reviews")),
        );
        expect(created.status).toBe(201);
        expect(created.data.review).toMatchObject({
          product_id: productId,
          rating: 5,
          title: "Breathable fabric",
          body: bodyText,
          language: "en",
          author_name: "Maria K.",
          verified_purchase: true,
          status: "pending",
        });
        assertNoPii(created.data);
        expect(JSON.stringify(created.data)).not.toContain("maria.katsou@example.com");
        expect(JSON.stringify(created.data)).not.toContain(realBuyer.id);

        const ownAfter = await api.get(
          `/store/customers/me/reviews?product_id=${productId}`,
          asStore(realBuyer.token),
        );
        expect(ownAfter.status).toBe(200);
        expect(ownAfter.data.bought).toBe(true);
        expect(ownAfter.data.review).toMatchObject({
          id: created.data.review.id,
          status: "pending",
          author_name: "Maria K.",
        });
        assertNoPii(ownAfter.data);

        // Duplicate active review -> 409.
        const dup = await api.post(
          "/store/customers/me/reviews",
          { product_id: productId, rating: 4, body: bodyText, language: "en" },
          asStore(realBuyer.token, signed("198.51.100.11", "POST", "/store/customers/me/reviews")),
        );
        expect(dup.status).toBe(409);

        // Pending review must NOT appear in any store read or count.
        const listPending = await api.get(`/store/products/${productId}/reviews`, asStore());
        expect(listPending.status).toBe(200);
        expect(listPending.data.reviews).toEqual([]);
        expect(listPending.data.summary).toEqual({
          average: 0,
          count: 0,
          distribution: [
            { stars: 5, count: 0 },
            { stars: 4, count: 0 },
            { stars: 3, count: 0 },
            { stars: 2, count: 0 },
            { stars: 1, count: 0 },
          ],
        });
        assertNoPii(listPending.data);

        const ratingsPending = await api.get(
          `/store/reviews/ratings?product_id[]=${productId}`,
          asStore(),
        );
        expect(ratingsPending.status).toBe(200);
        expect(ratingsPending.data.ratings).toEqual({});

        const featuredPending = await api.get("/store/reviews", asStore());
        expect(featuredPending.status).toBe(200);
        expect(featuredPending.data.reviews).toEqual([]);

        // Validation errors (400) and unpublished/missing product checks (404).
        const badRating = await api.post(
          "/store/customers/me/reviews",
          { product_id: productId, rating: 6, body: bodyText, language: "en" },
          asStore(nonBuyer.token, signed("198.51.100.12", "POST", "/store/customers/me/reviews")),
        );
        expect(badRating.status).toBe(400);

        const shortBody = await api.post(
          "/store/customers/me/reviews",
          { product_id: productId, rating: 5, body: "Too short", language: "en" },
          asStore(nonBuyer.token, signed("198.51.100.12", "POST", "/store/customers/me/reviews")),
        );
        expect(shortBody.status).toBe(400);

        const badLang = await api.post(
          "/store/customers/me/reviews",
          { product_id: productId, rating: 5, body: bodyText, language: "zz" },
          asStore(realBuyer.token, signed("198.51.100.13", "POST", "/store/customers/me/reviews")),
        );
        expect(badLang.status).toBe(400);

        expect(
          (await api.get("/store/products/prod_does_not_exist/reviews", asStore())).status,
        ).toBe(404);
        expect(
          (
            await api.get(
              "/store/customers/me/reviews?product_id=prod_does_not_exist",
              asStore(realBuyer.token),
            )
          ).status,
        ).toBe(404);
        expect(
          (
            await api.post(
              "/store/customers/me/reviews",
              { product_id: "prod_does_not_exist", rating: 5, body: bodyText, language: "en" },
              asStore(
                nonBuyer.token,
                signed("198.51.100.12", "POST", "/store/customers/me/reviews"),
              ),
            )
          ).status,
        ).toBe(404);
      });

      it("answers concurrent identical submits with one 201 and 409 for the rest", async () => {
        const container = getContainer();
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "rev-race");
        const collectionId = await createCollection(container, "Rev Race");
        const productId = await createProduct(
          container,
          {
            salesChannelId,
            shippingProfileId: (await query.graph({ entity: "shipping_profile", fields: ["id"] }))
              .data[0]!.id,
            publishableKey: "",
            regionId,
          },
          { handle: "rev-race-shirt", text: LINEN_SHIRT, categoryId, collectionId },
        );
        const { data: variants } = await query.graph({
          entity: "product_variant",
          fields: ["id"],
          filters: { product_id: productId },
        });
        const buyer = await createCustomerWithToken(container, "race@example.com", "Race", "Buyer");
        await placeOrderForVariant(container, buyer.id, "race@example.com", variants[0]!.id);

        // Five: D170's daily review writes. All pass the duplicate pre-check, one insert wins.
        const responses = await Promise.all(
          Array.from({ length: 5 }, () =>
            api.post(
              "/store/customers/me/reviews",
              { product_id: productId, rating: 5, body: "Sent twice by a double click." },
              asStore(buyer.token, signed("198.51.100.40", "POST", "/store/customers/me/reviews")),
            ),
          ),
        );

        expect(responses.map((res) => res.status).sort()).toEqual([201, 409, 409, 409, 409]);
        const reviews = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
        expect(await reviews.listReviews({ customer_id: buyer.id })).toHaveLength(1);
      });

      it("pages through reviews with one timestamp, each once, in id order", async () => {
        const container = getContainer();
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "rev-ties");
        const collectionId = await createCollection(container, "Rev Ties");
        const productId = await createProduct(
          container,
          {
            salesChannelId,
            shippingProfileId: (await query.graph({ entity: "shipping_profile", fields: ["id"] }))
              .data[0]!.id,
            publishableKey: "",
            regionId,
          },
          { handle: "rev-ties-shirt", text: LINEN_SHIRT, categoryId, collectionId },
        );

        // Inserted out of id order, so the table's own order cannot pass for the tie-breaker.
        const ids = [3, 7, 1, 5, 2, 6, 4].map((n) => `rev_tie_${n}`);
        const reviews = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
        const createdAt = new Date("2026-06-01T12:00:00.000Z");
        for (const id of ids) {
          const row = {
            id,
            product_id: productId,
            customer_id: `cus_${id}`,
            rating: 5,
            body: "Every one of these was written at the same moment.",
            language: "en",
            author_name: "Tie B.",
            status: "approved" as const,
            featured: true,
            created_at: createdAt,
          };
          await reviews.createReviews(row);
        }
        const expected = [...ids].sort().reverse();

        const pages = async (path: string, options: ReturnType<typeof asStore>) => {
          const seen: string[] = [];
          for (let offset = 0; offset < ids.length; offset += 2) {
            const res = await api.get(`${path}&limit=2&offset=${offset}`, options);
            expect(res.status).toBe(200);
            seen.push(...(res.data.reviews as { id: string }[]).map((review) => review.id));
          }
          return seen;
        };

        expect(await pages(`/store/products/${productId}/reviews?`, asStore())).toEqual(expected);
        expect(await pages(`/admin/reviews?product_id=${productId}`, asAdmin())).toEqual(expected);
        // A caller's own order gets the tie-breaker too.
        expect(
          await pages(`/admin/reviews?product_id=${productId}&order=-rating`, asAdmin()),
        ).toEqual(expected);

        const featured = await api.get("/store/reviews?limit=3", asStore());
        expect((featured.data.reviews as { id: string }[]).map((review) => review.id)).toEqual(
          expected.slice(0, 3),
        );
      });

      it("moderates, paginates, computes summary/ratings/featured, revalidates, deletes, and cascades", async () => {
        const container = getContainer();
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const shippingProfileId = (
          await query.graph({ entity: "shipping_profile", fields: ["id"] })
        ).data[0]!.id;
        const catA = await createCategory(container, SHIRTS_CATEGORY, "rev-cat-a");
        const colA = await createCollection(container, "Rev Col A");
        const prodA = await createProduct(
          container,
          { salesChannelId, shippingProfileId, publishableKey: "", regionId },
          { handle: "rev-shirt-a", text: LINEN_SHIRT, categoryId: catA, collectionId: colA },
        );
        const prodB = await createProduct(
          container,
          { salesChannelId, shippingProfileId, publishableKey: "", regionId },
          { handle: "rev-sweater-b", text: WOOL_SWEATER, categoryId: catA, collectionId: colA },
        );
        const { data: varsA } = await query.graph({
          entity: "product_variant",
          fields: ["id"],
          filters: { product_id: prodA },
        });
        const { data: varsB } = await query.graph({
          entity: "product_variant",
          fields: ["id"],
          filters: { product_id: prodB },
        });

        // Create 7 buyers for prodA (to test 6/page pagination) and 1 for prodB.
        const reviewIdsA: string[] = [];
        const customersA: { id: string; token: string }[] = [];
        for (let i = 0; i < 7; i += 1) {
          const email = `buyer-a-${i}@example.com`;
          const cust = await createCustomerWithToken(container, email, `User${i}`, "Tester");
          customersA.push(cust);
          await placeOrderForVariant(container, cust.id, email, varsA[0]!.id);
          const created = await api.post(
            "/store/customers/me/reviews",
            {
              product_id: prodA,
              rating: i < 5 ? 5 : 4,
              title: `Review ${i}`,
              body: `Detailed review text number ${i} with enough characters.`,
              language: i === 0 ? "de" : "en",
            },
            asStore(
              cust.token,
              signed(`198.51.100.${20 + i}`, "POST", "/store/customers/me/reviews"),
            ),
          );
          expect(created.status).toBe(201);
          reviewIdsA.push(created.data.review.id);
        }

        const custB = await createCustomerWithToken(
          container,
          "buyer-b@example.com",
          "Bela",
          "Ray",
        );
        await placeOrderForVariant(container, custB.id, "buyer-b@example.com", varsB[0]!.id);
        const createdB = await api.post(
          "/store/customers/me/reviews",
          {
            product_id: prodB,
            rating: 3,
            body: "Warm wool sweater that fits nicely in cold weather.",
            language: "fr",
          },
          asStore(custB.token, signed("198.51.100.40", "POST", "/store/customers/me/reviews")),
        );
        const revB = createdB.data.review.id as string;

        // Admin filters pending reviews (+ server-side summary when product_id is specified).
        const adminList = await api.get(
          `/admin/reviews?status=pending&product_id=${prodA}`,
          asAdmin(),
        );
        expect(adminList.status).toBe(200);
        expect(adminList.data.count).toBe(7);
        expect(adminList.data.summary).toMatchObject({ count: 0, average: 0 });

        // Reject revB first -> pending -> rejected must NOT emit storefront revalidation.
        const postCountBeforeReject = fakeStorefront.posts.length;
        expect(
          (await api.post(`/admin/reviews/${revB}`, { status: "rejected" }, asAdmin())).status,
        ).toBe(200);
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(
          fakeStorefront.posts.slice(postCountBeforeReject).some((b) => b.tags.includes("reviews")),
        ).toBe(false);

        // Featuring a non-approved (rejected/pending) review is rejected with 400.
        const featRejected = await api.post(
          `/admin/reviews/${revB}`,
          { featured: true },
          asAdmin(),
        );
        expect(featRejected.status).toBe(400);
        const featWithReject = await api.post(
          `/admin/reviews/${revB}`,
          { status: "rejected", featured: true },
          asAdmin(),
        );
        expect(featWithReject.status).toBe(400);

        // Batch approve all 7 for prodA -> emits shopblok.review.changed -> revalidates product:rev-shirt-a + reviews.
        const fromBatch = fakeStorefront.posts.length;
        const batchRes = await api.post(
          "/admin/reviews/batch",
          { ids: reviewIdsA, status: "approved" },
          asAdmin(),
        );
        expect(batchRes.status).toBe(200);
        await until(
          async () =>
            fakeStorefront.posts
              .slice(fromBatch)
              .find(
                (b) =>
                  b.expire === "max" &&
                  b.tags.includes("product:rev-shirt-a") &&
                  b.tags.includes("reviews"),
              ),
          { what: "revalidation for approved reviews" },
        );

        // Feature two of prodA's approved reviews (one de, one en).
        expect(
          (await api.post(`/admin/reviews/${reviewIdsA[0]}`, { featured: true }, asAdmin())).status,
        ).toBe(200);
        expect(
          (await api.post(`/admin/reviews/${reviewIdsA[6]}`, { featured: true }, asAdmin())).status,
        ).toBe(200);

        // Admin filters: rating, language, featured, and product summary.
        const adminFeaturedDe = await api.get(
          `/admin/reviews?product_id=${prodA}&rating=5&language=de&featured=true`,
          asAdmin(),
        );
        expect(adminFeaturedDe.status).toBe(200);
        expect(adminFeaturedDe.data.count).toBe(1);
        expect(adminFeaturedDe.data.reviews[0].id).toBe(reviewIdsA[0]);
        expect(adminFeaturedDe.data.summary).toMatchObject({ count: 7, average: 4.71 });

        // Moving an approved+featured review to rejected clears featured=false.
        expect(
          (await api.post(`/admin/reviews/${reviewIdsA[5]}`, { featured: true }, asAdmin())).status,
        ).toBe(200);
        const demoted = await api.post(
          `/admin/reviews/${reviewIdsA[5]}`,
          { status: "rejected" },
          asAdmin(),
        );
        expect(demoted.status).toBe(200);
        expect(demoted.data.review).toMatchObject({ status: "rejected", featured: false });
        // Restore reviewIdsA[5] to approved so the 7-review assertions below remain exact.
        expect(
          (await api.post(`/admin/reviews/${reviewIdsA[5]}`, { status: "approved" }, asAdmin()))
            .status,
        ).toBe(200);

        // Page 1 (6 reviews, newest first) & Page 2 (1 review).
        const page1 = await api.get(`/store/products/${prodA}/reviews`, asStore());
        expect(page1.status).toBe(200);
        expect(page1.data.reviews).toHaveLength(6);
        expect(page1.data.count).toBe(7);
        expect(page1.data.summary).toEqual({
          average: 4.71,
          count: 7,
          distribution: [
            { stars: 5, count: 5 },
            { stars: 4, count: 2 },
            { stars: 3, count: 0 },
            { stars: 2, count: 0 },
            { stars: 1, count: 0 },
          ],
        });
        assertNoPii(page1.data);

        const page2 = await api.get(`/store/products/${prodA}/reviews?offset=6`, asStore());
        expect(page2.status).toBe(200);
        expect(page2.data.reviews).toHaveLength(1);
        assertNoPii(page2.data);

        // Passing ?fields=id is rejected (400) so callers cannot strip fields required by PublicReview.
        const withFields = await api.get(`/store/products/${prodA}/reviews?fields=id`, asStore());
        expect(withFields.status).toBe(400);

        // Batched ratings.
        const ratings = await api.get(
          `/store/reviews/ratings?product_id[]=${prodA}&product_id[]=${prodB}`,
          asStore(),
        );
        expect(ratings.status).toBe(200);
        expect(ratings.data.ratings).toEqual({
          [prodA]: { average: 4.71, count: 7 },
        });

        // Featured filters.
        const featDe = await api.get(
          `/store/reviews?category_id=${catA}&collection_id=${colA}&min_rating=5&language=de&limit=12`,
          asStore(),
        );
        expect(featDe.status).toBe(200);
        expect(featDe.data.reviews).toHaveLength(1);
        expect(featDe.data.reviews[0]).toMatchObject({
          id: reviewIdsA[0],
          product_id: prodA,
          language: "de",
        });
        assertNoPii(featDe.data);

        // Another customer deleting customer 0's review -> 404.
        const otherDel = await api.delete(
          `/store/customers/me/reviews/${reviewIdsA[0]}`,
          asStore(customersA[1]!.token),
        );
        expect(otherDel.status).toBe(404);

        // Customer 6 deletes own approved review -> 200 and summary updates (count 7 -> 6).
        const ownDel = await api.delete(
          `/store/customers/me/reviews/${reviewIdsA[6]}`,
          asStore(customersA[6]!.token),
        );
        expect(ownDel.status).toBe(200);
        const afterOwnDel = await api.get(`/store/products/${prodA}/reviews`, asStore());
        expect(afterOwnDel.data.summary.count).toBe(6);

        // Customer 6 can rewrite after deleting (partial unique index WHERE deleted_at IS NULL).
        const rewrite = await api.post(
          "/store/customers/me/reviews",
          {
            product_id: prodA,
            rating: 5,
            body: "Updated thoughts after wearing it for a month.",
            language: "en",
          },
          asStore(
            customersA[6]!.token,
            signed("198.51.100.26", "POST", "/store/customers/me/reviews"),
          ),
        );
        expect(rewrite.status).toBe(201);

        // Customer 0 deleted -> their approved review cascades and summary updates (count 6 -> 5).
        await deleteCustomersWorkflow(container).run({
          input: { ids: [customersA[0]!.id] },
        });
        await until(
          async () => {
            const res = await api.get(`/store/products/${prodA}/reviews`, asStore());
            return res.data.summary.count === 5 ? res.data.summary : undefined;
          },
          { what: "customer.deleted review cascade" },
        );

        // Product deleted -> remaining reviews for prodA cascade.
        await deleteProductsWorkflow(container).run({
          input: { ids: [prodA] },
        });
        const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
        await until(
          async () => {
            const remaining = await reviewsService.listReviews({ product_id: prodA });
            return remaining.length === 0 ? true : undefined;
          },
          { what: "product.deleted review cascade" },
        );
      });

      it("rate limits the 6th review write in a day with 429 and Retry-After (D170)", async () => {
        const container = getContainer();
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const shippingProfileId = (
          await query.graph({ entity: "shipping_profile", fields: ["id"] })
        ).data[0]!.id;
        const catId = await createCategory(container, SHIRTS_CATEGORY, "rl-cat");
        const colId = await createCollection(container, "RL Col");

        const customer = await createCustomerWithToken(
          container,
          "prolific@example.com",
          "Prolific",
          "Reviewer",
        );

        const productIds: string[] = [];
        for (let i = 0; i < 6; i += 1) {
          const productId = await createProduct(
            container,
            { salesChannelId, shippingProfileId, publishableKey: "", regionId },
            { handle: `rl-prod-${i}`, text: LINEN_SHIRT, categoryId: catId, collectionId: colId },
          );
          productIds.push(productId);
          const { data: vars } = await query.graph({
            entity: "product_variant",
            fields: ["id"],
            filters: { product_id: productId },
          });
          await placeOrderForVariant(container, customer.id, "prolific@example.com", vars[0]!.id);
        }

        for (let i = 0; i < 5; i += 1) {
          const res = await api.post(
            "/store/customers/me/reviews",
            {
              product_id: productIds[i],
              rating: 5,
              body: `Fifth-limit check review number ${i} with enough length.`,
              language: "en",
            },
            asStore(
              customer.token,
              signed(`198.51.100.${60 + i}`, "POST", "/store/customers/me/reviews"),
            ),
          );
          expect(res.status).toBe(201);
        }

        const sixth = await api.post(
          "/store/customers/me/reviews",
          {
            product_id: productIds[5],
            rating: 5,
            body: "Sixth review today should be refused by the rate limiter.",
            language: "en",
          },
          asStore(customer.token, signed("198.51.100.69", "POST", "/store/customers/me/reviews")),
        );
        expect(sixth.status).toBe(429);
        const retryAfter = Number(sixth.headers["retry-after"]);
        expect(Number.isInteger(retryAfter)).toBe(true);
        expect(retryAfter).toBeGreaterThan(0);
        expect(sixth.data.type).toBe("too_many_requests");
      });

      it("seeds demo reviews where every reviewer passes the purchase check (SEED_DEMO)", async () => {
        const container = getContainer();
        await seedDemoCatalog({ container, args: [] } as never);

        const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
        const query = container.resolve(ContainerRegistrationKeys.QUERY);

        const allReviews = await reviewsService.listReviews({}, { take: null });
        expect(allReviews.length).toBeGreaterThanOrEqual(20);

        // Newest first is the list's own order, so a product's first page is the same on every seed.
        const seeded = await reviewsService.listReviews(
          { body: DEMO_REVIEWS.map((spec) => spec.body) },
          { take: null, order: { created_at: "DESC", id: "DESC" } },
        );
        expect(seeded.map((review) => review.body)).toEqual(DEMO_REVIEWS.map((spec) => spec.body));

        const customerIds = [...new Set(allReviews.map((r) => r.customer_id))];
        const productIds = [...new Set(allReviews.map((r) => r.product_id))];

        const [{ data: orders }, { data: variants }, { data: products }] = await Promise.all([
          query.graph({
            entity: "order",
            fields: [
              "id",
              "customer_id",
              "status",
              "is_draft_order",
              "canceled_at",
              "items.product_id",
              "items.variant_id",
            ],
            filters: { customer_id: customerIds },
          }) as Promise<{ data: (OrderForPurchaseCheck & { customer_id: string })[] }>,
          query.graph({
            entity: "product_variant",
            fields: ["id", "product_id"],
            filters: { product_id: productIds },
          }) as Promise<{ data: { id: string; product_id: string }[] }>,
          query.graph({
            entity: "product",
            fields: ["id", "handle"],
            filters: { handle: ["demo-heritage-hoodie", "demo-dotted-notebook"] },
          }) as Promise<{ data: { id: string; handle: string }[] }>,
        ]);

        const ordersByCustomer = new Map<string, OrderForPurchaseCheck[]>();
        for (const order of orders) {
          const list = ordersByCustomer.get(order.customer_id) ?? [];
          list.push(order);
          ordersByCustomer.set(order.customer_id, list);
        }

        const variantsByProduct = new Map<string, Set<string>>();
        for (const variant of variants) {
          const set = variantsByProduct.get(variant.product_id) ?? new Set<string>();
          set.add(variant.id);
          variantsByProduct.set(variant.product_id, set);
        }

        for (const review of allReviews) {
          expect(review.verified_purchase).toBe(true);
          const customerOrders = ordersByCustomer.get(review.customer_id) ?? [];
          const productVariants = variantsByProduct.get(review.product_id) ?? new Set();
          expect(hasPurchasedProduct(customerOrders, review.product_id, productVariants)).toBe(
            true,
          );
        }

        const hoodie = products.find((p) => p.handle === "demo-heritage-hoodie")!;
        const notebook = products.find((p) => p.handle === "demo-dotted-notebook")!;
        const hoodiePage2 = await api.get(
          `/store/products/${hoodie.id}/reviews?offset=6`,
          asStore(),
        );
        expect(hoodiePage2.status).toBe(200);
        expect(hoodiePage2.data.reviews.length).toBeGreaterThanOrEqual(1);
        expect(hoodiePage2.data.summary.count).toBeGreaterThanOrEqual(7);

        const notebookReviews = await api.get(`/store/products/${notebook.id}/reviews`, asStore());
        expect(notebookReviews.status).toBe(200);
        expect(notebookReviews.data.summary.count).toBe(0);
      });
    });
  },
});
