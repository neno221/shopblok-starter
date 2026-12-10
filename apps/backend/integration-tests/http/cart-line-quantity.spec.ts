/**
 * M9 T134 (`LOG-16`): atomic server-side enforcement of the 99-unit cart line quantity cap via
 * Medusa's `createCartWorkflow`, `addToCartWorkflow`, and `updateLineItemInCartWorkflow`
 * validation hooks (`src/workflows/hooks/cart-line-quantity.ts`).
 *
 * Run (the compose stack up, from the repo root):
 *
 *   MEDUSA_FF_CACHING=true pnpm --filter @shopblok/backend test:integration:http cart-line-quantity.spec
 */
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows";

jest.setTimeout(120_000);

const anyStatus = { validateStatus: () => true };

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("M9 LOG-16: atomic cart line quantity cap (<= 99)", () => {
      let storeHeaders: Record<string, string>;
      let regionId: string;
      let variantId: string;

      beforeEach(async () => {
        const container = getContainer();
        const fulfillment = container.resolve(Modules.FULFILLMENT);
        const existingProfiles = await fulfillment.listShippingProfiles({ type: "default" });
        const profile =
          existingProfiles[0] ??
          (await fulfillment.createShippingProfiles({
            name: "Default Shipping Profile",
            type: "default",
          }));

        const {
          result: [salesChannel],
        } = await createSalesChannelsWorkflow(container).run({
          input: { salesChannelsData: [{ name: "Default Sales Channel" }] },
        });
        const {
          result: [apiKey],
        } = await createApiKeysWorkflow(container).run({
          input: { api_keys: [{ title: "Storefront", type: "publishable", created_by: "" }] },
        });
        await linkSalesChannelsToApiKeyWorkflow(container).run({
          input: { id: apiKey!.id, add: [salesChannel!.id] },
        });
        storeHeaders = { "x-publishable-api-key": apiKey!.token };

        const {
          result: [region],
        } = await createRegionsWorkflow(container).run({
          input: {
            regions: [
              {
                name: "Europe",
                currency_code: "eur",
                countries: ["de"],
              },
            ],
          },
        });
        regionId = region!.id;

        const {
          result: [product],
        } = await createProductsWorkflow(container).run({
          input: {
            products: [
              {
                title: "Ceramic Mug",
                handle: "cap-test-mug",
                status: "published",
                shipping_profile_id: profile.id,
                sales_channels: [{ id: salesChannel!.id }],
                options: [{ title: "Size", values: ["One Size"] }],
                variants: [
                  {
                    title: "One Size",
                    sku: "CAP-MUG-1",
                    manage_inventory: false,
                    options: { Size: "One Size" },
                    prices: [{ currency_code: "eur", amount: 12 }],
                  },
                ],
              },
            ],
          },
        });
        variantId = product!.variants[0]!.id;
      });

      const createCart = async (items?: { variant_id: string; quantity: number }[]) =>
        api.post(
          "/store/carts",
          { region_id: regionId, ...(items ? { items } : {}) },
          { headers: storeHeaders, ...anyStatus },
        );

      it("rejects > 99 on cart create, line add, and line update while allowing 99 and 0 (removal)", async () => {
        const overCreate = await createCart([{ variant_id: variantId, quantity: 100 }]);
        expect(overCreate.status).toBe(400);

        const created = await createCart();
        expect(created.status).toBe(200);
        const cartId = created.data.cart.id as string;

        const overAdd = await api.post(
          `/store/carts/${cartId}/line-items`,
          { variant_id: variantId, quantity: 100 },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(overAdd.status).toBe(400);

        const okAdd = await api.post(
          `/store/carts/${cartId}/line-items`,
          { variant_id: variantId, quantity: 99 },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(okAdd.status).toBe(200);
        const lineId = okAdd.data.cart.items[0].id as string;
        expect(okAdd.data.cart.items[0].quantity).toBe(99);

        const overUpdate = await api.post(
          `/store/carts/${cartId}/line-items/${lineId}`,
          { quantity: 100 },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(overUpdate.status).toBe(400);

        const removeUpdate = await api.post(
          `/store/carts/${cartId}/line-items/${lineId}`,
          { quantity: 0 },
          { headers: storeHeaders, ...anyStatus },
        );
        expect(removeUpdate.status).toBe(200);
        expect(removeUpdate.data.cart.items).toHaveLength(0);
      });

      it("serializes concurrent adds under Medusa's cart lock so two 60-unit adds never exceed 99", async () => {
        const created = await createCart();
        expect(created.status).toBe(200);
        const cartId = created.data.cart.id as string;

        const [first, second] = await Promise.all([
          api.post(
            `/store/carts/${cartId}/line-items`,
            { variant_id: variantId, quantity: 60 },
            { headers: storeHeaders, ...anyStatus },
          ),
          api.post(
            `/store/carts/${cartId}/line-items`,
            { variant_id: variantId, quantity: 60 },
            { headers: storeHeaders, ...anyStatus },
          ),
        ]);

        expect([first.status, second.status].sort()).toEqual([200, 400]);

        const finalCart = await api.get(`/store/carts/${cartId}`, { headers: storeHeaders });
        expect(finalCart.status).toBe(200);
        expect(finalCart.data.cart.items).toHaveLength(1);
        expect(finalCart.data.cart.items[0].quantity).toBe(60);
      });
    });
  },
});
