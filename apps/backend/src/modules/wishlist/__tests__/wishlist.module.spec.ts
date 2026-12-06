import path from "node:path";

import { moduleIntegrationTestRunner } from "@medusajs/test-utils";

import { WISHLIST_MODULE, type WishlistModuleService } from "../index";
import Wishlist from "../models/wishlist";
import WishlistItem from "../models/wishlist-item";

jest.setTimeout(120_000);

moduleIntegrationTestRunner<WishlistModuleService>({
  moduleName: WISHLIST_MODULE,
  moduleModels: [Wishlist, WishlistItem],
  resolve: path.resolve(__dirname, ".."),
  pathToMigrations: path.resolve(__dirname, "../migrations"),
  testSuite: ({ service }) => {
    describe("WishlistModuleService (Postgres + migrations)", () => {
      it("enforces unique active (customer_id, sales_channel_id) wishlists and allows recreation after soft delete", async () => {
        const first = await service.getOrCreateWishlist("cus_wish_1", "sc_1");
        const same = await service.getOrCreateWishlist("cus_wish_1", "sc_1");
        expect(same.id).toBe(first.id);

        const otherChannel = await service.getOrCreateWishlist("cus_wish_1", "sc_2");
        expect(otherChannel.id).not.toBe(first.id);

        await expect(
          service.createWishlists({ customer_id: "cus_wish_1", sales_channel_id: "sc_1" }),
        ).rejects.toThrow();

        await service.softDeleteWishlists([first.id]);
        const recreated = await service.getOrCreateWishlist("cus_wish_1", "sc_1");
        expect(recreated.id).not.toBe(first.id);
      });

      it("enforces unique active (wishlist_id, product_id) and orders items newest-first", async () => {
        const wishlist = await service.getOrCreateWishlist("cus_wish_2", "sc_1");
        const item1 = await service.createWishlistItems({
          wishlist_id: wishlist.id,
          product_id: "prod_a",
          variant_id: "var_a1",
        });

        await expect(
          service.createWishlistItems({
            wishlist_id: wishlist.id,
            product_id: "prod_a",
            variant_id: "var_a2",
          }),
        ).rejects.toThrow();

        await new Promise((resolve) => setTimeout(resolve, 15));
        const item2 = await service.createWishlistItems({
          wishlist_id: wishlist.id,
          product_id: "prod_b",
          variant_id: null,
        });

        const snapshot = await service.listOrderedSnapshot(wishlist.id);
        expect(snapshot.product_ids).toEqual(["prod_b", "prod_a"]);
        expect(snapshot.items[0]?.variant_id).toBeNull();
        expect(snapshot.items[1]?.variant_id).toBe("var_a1");

        await service.softDeleteWishlistItems([item1.id]);
        const recreated = await service.createWishlistItems({
          wishlist_id: wishlist.id,
          product_id: "prod_a",
          variant_id: "var_a2",
        });
        expect(recreated.id).not.toBe(item1.id);
        expect(recreated.id).not.toBe(item2.id);
      });
    });
  },
});
