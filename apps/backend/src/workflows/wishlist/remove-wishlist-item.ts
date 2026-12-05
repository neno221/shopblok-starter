import { MedusaError } from "@medusajs/framework/utils";
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk";

import { WISHLIST_MODULE, type WishlistModuleService } from "../../modules/wishlist";

export type RemoveWishlistItemInput = {
  customer_id: string;
  sales_channel_id: string;
  product_id: string;
};

const removeWishlistItemStep = createStep(
  "remove-wishlist-item",
  async (input: RemoveWishlistItemInput, { container }) => {
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    const wishlists = await wishlistService.listWishlists(
      { customer_id: input.customer_id, sales_channel_id: input.sales_channel_id },
      { take: 1, select: ["id"] },
    );
    const wishlist = wishlists[0];
    if (!wishlist) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Wishlist item for product ${input.product_id} was not found`,
      );
    }

    const items = await wishlistService.listWishlistItems(
      { wishlist_id: wishlist.id, product_id: input.product_id },
      { take: 1, select: ["id"] },
    );
    const item = items[0];
    if (!item) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Wishlist item for product ${input.product_id} was not found`,
      );
    }

    await wishlistService.softDeleteWishlistItems([item.id]);
    const snapshot = await wishlistService.listOrderedSnapshot(wishlist.id);
    return new StepResponse(
      { deleted: true, items: snapshot.items, product_ids: snapshot.product_ids },
      item.id,
    );
  },
  async (deletedId, { container }) => {
    if (!deletedId) return;
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    await wishlistService.restoreWishlistItems([deletedId]);
  },
);

export const removeWishlistItemWorkflow = createWorkflow(
  "remove-wishlist-item",
  (input: RemoveWishlistItemInput) => {
    const result = removeWishlistItemStep(input);
    return new WorkflowResponse(result);
  },
);
