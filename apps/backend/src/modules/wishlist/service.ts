import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import type { Context } from "@medusajs/framework/types";
import { InjectManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";

import { isUniqueViolation } from "../../lib/db-errors";
import {
  sortWishlistItemsNewestFirst,
  toPublicWishlistItem,
  type WishlistItemDto,
  type WishlistItemRow,
} from "../../lib/wishlist";
import Wishlist from "./models/wishlist";
import WishlistItem from "./models/wishlist-item";

export type WishlistSnapshot = {
  items: WishlistItemDto[];
  product_ids: string[];
};

/**
 * Custom Medusa module for customer wishlists (D157, D164).
 *
 * Scoped to one wishlist per `(customer_id, sales_channel_id)` with up to 100 unique products,
 * returned newest-first.
 */
class WishlistModuleService extends MedusaService({
  Wishlist,
  WishlistItem,
}) {
  /**
   * Returns the active wishlist for `(customerId, salesChannelId)`, creating one if needed and
   * handling concurrent creation races via the partial unique index.
   */
  @InjectManager()
  async getOrCreateWishlist(
    customerId: string,
    salesChannelId: string,
    @MedusaContext() sharedContext: Context<EntityManager> = {},
  ) {
    const existing = await this.listWishlists(
      { customer_id: customerId, sales_channel_id: salesChannelId },
      { take: 1 },
      sharedContext,
    );
    if (existing[0]) return existing[0];

    try {
      return await this.createWishlists(
        { customer_id: customerId, sales_channel_id: salesChannelId },
        sharedContext,
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        const retried = await this.listWishlists(
          { customer_id: customerId, sales_channel_id: salesChannelId },
          { take: 1 },
          sharedContext,
        );
        if (retried[0]) return retried[0];
      }
      throw error;
    }
  }

  /**
   * Reads a wishlist's active items ordered newest-first (`created_at DESC, id DESC`).
   */
  @InjectManager()
  async listOrderedSnapshot(
    wishlistId: string,
    @MedusaContext() sharedContext: Context<EntityManager> = {},
  ): Promise<WishlistSnapshot> {
    const rows = await this.listWishlistItems(
      { wishlist_id: wishlistId },
      {
        take: null,
        select: ["id", "product_id", "variant_id", "created_at"],
        order: { created_at: "DESC", id: "DESC" },
      },
      sharedContext,
    );
    const ordered = sortWishlistItemsNewestFirst(rows as unknown as WishlistItemRow[]);
    const items = ordered.map(toPublicWishlistItem);
    return {
      items,
      product_ids: items.map((item) => item.product_id),
    };
  }

  /**
   * Verifies that both `wishlist` and `wishlist_item` tables exist in Postgres (`doctor --online`).
   */
  @InjectManager()
  async checkTables(@MedusaContext() sharedContext: Context<EntityManager> = {}): Promise<void> {
    const knex = sharedContext.manager!.getKnex();
    await knex("wishlist").select("id").limit(1);
    await knex("wishlist_item").select("id").limit(1);
  }
}

export default WishlistModuleService;
