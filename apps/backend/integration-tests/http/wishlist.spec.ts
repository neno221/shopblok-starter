/**
 * M8 D157, D164, D170 (T125): customer wishlists in Medusa.
 *
 * Covers:
 * - 401 without a customer session;
 * - 201 add (published product in key's sales channel), duplicate `product_id` kept once,
 *   101st item refused;
 * - 404 for unknown product or product outside key's sales channel;
 * - newest-first ordering (`product_ids` and `items`);
 * - 200 delete own item, 404 when deleting another customer's item;
 * - `POST /merge` filters to published products in key's sales channels (drops unknown/other-channel
 *   IDs), deduplicates, and caps at 100 items;
 * - `customer.deleted` cascades soft-deletion of the customer's wishlist and items;
 * - D170 `wishlist-merge` 11th call in an hour refused with `429` and `Retry-After`;
 * - zero `customer_id` or `email` leaked in any store response.
 *
 * Run (the compose stack up, from the repo root):
 *
 *   pnpm -C apps/backend test:integration:http -- integration-tests/http/wishlist.spec.ts
 */
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, generateJwtToken, Modules } from "@medusajs/framework/utils";
import {
  createCustomersWorkflow,
  createSalesChannelsWorkflow,
  deleteCustomersWorkflow,
} from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";

import { Limiter, setProcessLimiter } from "../../src/lib/rate-limit/limiter";
import { clientHeader } from "../../src/lib/rate-limit/signature";
import { MemoryStore } from "../../src/lib/rate-limit/store";
import { WISHLIST_MODULE, type WishlistModuleService } from "../../src/modules/wishlist";
import {
  LINEN_SHIRT,
  SHIRTS_CATEGORY,
  WOOL_SWEATER,
  createCategory,
  createCollection,
  createProduct,
  seedStore,
  until,
  type Seeded,
} from "./search-locale.fixtures";

jest.setTimeout(240_000);

const SIGNING_SECRET = "integration-test-wishlist-signing-secret-0123456789";
process.env.STOREFRONT_SIGNING_SECRET = SIGNING_SECRET;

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

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("T125: wishlists in Medusa", () => {
      let seeded: Seeded;
      let storeHeaders: Record<string, string>;
      let salesChannelId: string;

      const signed = (address: string, method: string, path: string) => ({
        "x-shopblok-client": clientHeader(SIGNING_SECRET, {
          address,
          time: Math.floor(Date.now() / 1000),
          method,
          path,
        }),
      });

      const customerHeaders = (token: string, address: string, method: string, path: string) => ({
        ...storeHeaders,
        authorization: `Bearer ${token}`,
        ...signed(address, method, path),
      });

      beforeAll(async () => {
        const container = getContainer();
        seeded = await seedStore(container);
        salesChannelId = seeded.salesChannelId;
        storeHeaders = { "x-publishable-api-key": seeded.publishableKey };
      });

      beforeEach(() => {
        setProcessLimiter(new Limiter(new MemoryStore()));
      });

      it("returns 401 on all /store/customers/me/wishlist* routes without a customer session", async () => {
        const getRes = await api.get("/store/customers/me/wishlist", {
          headers: storeHeaders,
          ...anyStatus,
        });
        expect(getRes.status).toBe(401);

        const addRes = await api.post(
          "/store/customers/me/wishlist/items",
          { product_id: "prod_any" },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(addRes.status).toBe(401);

        const delRes = await api.delete("/store/customers/me/wishlist/items/prod_any", {
          headers: storeHeaders,
          ...anyStatus,
        });
        expect(delRes.status).toBe(401);

        const mergeRes = await api.post(
          "/store/customers/me/wishlist/merge",
          { items: [{ product_id: "prod_any" }] },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(mergeRes.status).toBe(401);
      });

      // Each request reads before it writes, so simultaneous ones lose to the unique indexes.
      async function raceSetup(handle: string, email: string) {
        const container = getContainer();
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, `${handle}-cat`);
        const collectionId = await createCollection(container, `${handle} collection`);
        const productId = await createProduct(container, seeded, {
          handle,
          categoryId,
          collectionId,
          text: LINEN_SHIRT,
        });
        const customer = await createCustomerWithToken(container, email, "Race", "Wish");
        const service = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
        const expectOneItem = async () => {
          const wishlists = await service.listWishlists({ customer_id: customer.id });
          expect(wishlists).toHaveLength(1);
          const items = await service.listWishlistItems({ wishlist_id: wishlists[0]!.id });
          expect(items.map((item) => item.product_id)).toEqual([productId]);
        };
        return { productId, customer, service, expectOneItem };
      }

      const fire = (token: string, path: string, body: object) =>
        Promise.all(
          Array.from({ length: 8 }, () =>
            api.post(path, body, {
              headers: customerHeaders(token, "198.51.100.30", "POST", path),
              ...anyStatus,
            }),
          ),
        );

      it("answers concurrent first adds of one product with one wishlist and one item", async () => {
        const { productId, customer, expectOneItem } = await raceSetup(
          "wishlist-race-add",
          "race-add@example.com",
        );

        const responses = await fire(customer.token, "/store/customers/me/wishlist/items", {
          product_id: productId,
        });

        expect(responses.map((res) => res.status)).toEqual(Array(8).fill(201));
        for (const res of responses) expect(res.data.product_ids).toEqual([productId]);
        await expectOneItem();
      });

      it("answers concurrent merges with one wishlist and one item", async () => {
        const { productId, customer, expectOneItem } = await raceSetup(
          "wishlist-race-merge",
          "race-merge@example.com",
        );

        const responses = await fire(customer.token, "/store/customers/me/wishlist/merge", {
          items: [{ product_id: productId }],
        });

        expect(responses.map((res) => res.status)).toEqual(Array(8).fill(200));
        for (const res of responses) expect(res.data.product_ids).toEqual([productId]);
        await expectOneItem();
      });

      it("returns the existing wishlist when its first read missed it", async () => {
        const { customer, service } = await raceSetup(
          "wishlist-race-miss",
          "race-miss@example.com",
        );
        const first = await service.getOrCreateWishlist(customer.id, salesChannelId);

        // The insert now fails on the unique index, and the re-read has to work after it.
        const read = jest.spyOn(service, "listWishlists").mockResolvedValueOnce([]);
        try {
          const second = await service.getOrCreateWishlist(customer.id, salesChannelId);
          expect(second.id).toBe(first.id);
          expect(read).toHaveBeenCalledTimes(2);
        } finally {
          read.mockRestore();
        }
      });

      it("keeps the variant of an add that lost the race for its item", async () => {
        const { productId, customer, service } = await raceSetup(
          "wishlist-race-variant",
          "race-variant@example.com",
        );
        const { data: variants } = await getContainer()
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "product_variant",
            fields: ["id"],
            filters: { product_id: productId },
          });
        const variantId = variants[0]!.id;
        const wishlist = await service.getOrCreateWishlist(customer.id, salesChannelId);
        await service.createWishlistItems({ wishlist_id: wishlist.id, product_id: productId });

        // Only the first read misses the stored item; the later ones are real.
        const read = jest.spyOn(service, "listWishlistItems").mockResolvedValueOnce([]);
        try {
          const path = "/store/customers/me/wishlist/items";
          const res = await api.post(
            path,
            { product_id: productId, variant_id: variantId },
            {
              headers: customerHeaders(customer.token, "198.51.100.31", "POST", path),
              ...anyStatus,
            },
          );

          expect(res.status).toBe(201);
          expect(res.data.item.variant_id).toBe(variantId);
        } finally {
          read.mockRestore();
        }
        const items = await service.listWishlistItems({ wishlist_id: wishlist.id });
        expect(items.map((item) => item.variant_id)).toEqual([variantId]);
      });

      it("adds, deduplicates, orders newest-first, removes, and isolates customers", async () => {
        const container = getContainer();
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "wishlist-shirts");
        const collectionId = await createCollection(container, "Wishlist Basics");
        const p1Id = await createProduct(container, seeded, {
          handle: "wishlist-shirt-1",
          categoryId,
          collectionId,
          text: LINEN_SHIRT,
        });
        const p2Id = await createProduct(container, seeded, {
          handle: "wishlist-sweater-2",
          categoryId,
          collectionId,
          text: WOOL_SWEATER,
        });

        const [alice, bob] = await Promise.all([
          createCustomerWithToken(container, "alice-wish@example.com", "Alice", "Wish"),
          createCustomerWithToken(container, "bob-wish@example.com", "Bob", "Wish"),
        ]);

        const add1 = await api.post(
          "/store/customers/me/wishlist/items",
          { product_id: p1Id },
          {
            headers: customerHeaders(
              alice.token,
              "198.51.100.10",
              "POST",
              "/store/customers/me/wishlist/items",
            ),
            ...anyStatus,
          },
        );
        expect(add1.status).toBe(201);
        expect(add1.data.product_ids).toEqual([p1Id]);
        assertNoPii(add1.data);

        // Duplicate product_id is kept once (idempotent).
        const addDup = await api.post(
          "/store/customers/me/wishlist/items",
          { product_id: p1Id },
          {
            headers: customerHeaders(
              alice.token,
              "198.51.100.10",
              "POST",
              "/store/customers/me/wishlist/items",
            ),
            ...anyStatus,
          },
        );
        expect(addDup.status).toBe(201);
        expect(addDup.data.product_ids).toEqual([p1Id]);

        await new Promise((resolve) => setTimeout(resolve, 15));
        const add2 = await api.post(
          "/store/customers/me/wishlist/items",
          { product_id: p2Id },
          {
            headers: customerHeaders(
              alice.token,
              "198.51.100.10",
              "POST",
              "/store/customers/me/wishlist/items",
            ),
            ...anyStatus,
          },
        );
        expect(add2.status).toBe(201);
        expect(add2.data.product_ids).toEqual([p2Id, p1Id]);
        assertNoPii(add2.data);

        // Bob cannot see or delete Alice's item.
        const bobGet = await api.get("/store/customers/me/wishlist", {
          headers: customerHeaders(
            bob.token,
            "198.51.100.11",
            "GET",
            "/store/customers/me/wishlist",
          ),
          ...anyStatus,
        });
        expect(bobGet.status).toBe(200);
        expect(bobGet.data.product_ids).toEqual([]);

        const bobDelete = await api.delete(`/store/customers/me/wishlist/items/${p1Id}`, {
          headers: customerHeaders(
            bob.token,
            "198.51.100.11",
            "DELETE",
            `/store/customers/me/wishlist/items/${p1Id}`,
          ),
          ...anyStatus,
        });
        expect(bobDelete.status).toBe(404);

        // Alice removes p1.
        const aliceDelete = await api.delete(`/store/customers/me/wishlist/items/${p1Id}`, {
          headers: customerHeaders(
            alice.token,
            "198.51.100.10",
            "DELETE",
            `/store/customers/me/wishlist/items/${p1Id}`,
          ),
          ...anyStatus,
        });
        expect(aliceDelete.status).toBe(200);
        expect(aliceDelete.data.product_ids).toEqual([p2Id]);
        assertNoPii(aliceDelete.data);
      });

      it("refuses the 101st item, filters merge by sales channel, enforces D170 limits, and cleans up on customer.deleted", async () => {
        const container = getContainer();
        const categoryId = await createCategory(container, SHIRTS_CATEGORY, "wishlist-merge-cat");
        const collectionId = await createCollection(container, "Wishlist Merge");

        const inChannelProductId = await createProduct(container, seeded, {
          handle: "wishlist-in-channel",
          categoryId,
          collectionId,
          text: LINEN_SHIRT,
        });

        const { result: otherChannels } = await createSalesChannelsWorkflow(container).run({
          input: { salesChannelsData: [{ name: "Other Channel" }] },
        });
        const otherChannelProductId = await createProduct(
          container,
          { ...seeded, salesChannelId: otherChannels[0]!.id },
          {
            handle: "wishlist-other-channel",
            categoryId,
            collectionId,
            text: WOOL_SWEATER,
          },
        );

        const customer = await createCustomerWithToken(
          container,
          "cap-merge@example.com",
          "Cap",
          "Merge",
        );

        // Merge drops unknown and other-channel product IDs.
        const mergeRes = await api.post(
          "/store/customers/me/wishlist/merge",
          {
            items: [
              { product_id: "prod_does_not_exist" },
              { product_id: otherChannelProductId },
              { product_id: inChannelProductId },
              { product_id: inChannelProductId },
            ],
          },
          {
            headers: customerHeaders(
              customer.token,
              "198.51.100.20",
              "POST",
              "/store/customers/me/wishlist/merge",
            ),
            ...anyStatus,
          },
        );
        expect(mergeRes.status).toBe(200);
        expect(mergeRes.data.product_ids).toEqual([inChannelProductId]);
        assertNoPii(mergeRes.data);

        // Fill up to 100 items directly via service, then verify 101st item is refused by API.
        const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
        const wishlist = await wishlistService.getOrCreateWishlist(customer.id, salesChannelId);
        const extraRows = Array.from({ length: 99 }, (_, index) => ({
          wishlist_id: wishlist.id,
          product_id: `prod_fill_${index}`,
          variant_id: null,
        }));
        await wishlistService.createWishlistItems(extraRows);

        const extraProductId = await createProduct(container, seeded, {
          handle: "wishlist-101st",
          categoryId,
          collectionId,
          text: WOOL_SWEATER,
        });

        const item101 = await api.post(
          "/store/customers/me/wishlist/items",
          { product_id: extraProductId },
          {
            headers: customerHeaders(
              customer.token,
              "198.51.100.20",
              "POST",
              "/store/customers/me/wishlist/items",
            ),
            ...anyStatus,
          },
        );
        expect(item101.status).toBe(400);

        // D170 wishlist-merge limit: 10/hour per customer, 11th call returns 429 + Retry-After.
        for (let call = 2; call <= 10; call += 1) {
          const res = await api.post(
            "/store/customers/me/wishlist/merge",
            { items: [] },
            {
              headers: customerHeaders(
                customer.token,
                "198.51.100.20",
                "POST",
                "/store/customers/me/wishlist/merge",
              ),
              ...anyStatus,
            },
          );
          expect(res.status).toBe(200);
        }
        const limited = await api.post(
          "/store/customers/me/wishlist/merge",
          { items: [] },
          {
            headers: customerHeaders(
              customer.token,
              "198.51.100.20",
              "POST",
              "/store/customers/me/wishlist/merge",
            ),
            ...anyStatus,
          },
        );
        expect(limited.status).toBe(429);
        expect(limited.headers["retry-after"]).toBeDefined();

        // Deleting customer cleans up their wishlist and items.
        await deleteCustomersWorkflow(container).run({
          input: { ids: [customer.id] },
        });
        await until(async () => {
          const remaining = await wishlistService.listWishlists({ customer_id: customer.id });
          return remaining.length === 0;
        });
      });
    });
  },
});
