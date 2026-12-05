import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk";

import { WISHLIST_MODULE, type WishlistModuleService } from "../../modules/wishlist";

export type DeleteCustomerWishlistInput = {
  customer_ids: string[];
};

const softDeleteCustomerWishlistsStep = createStep(
  "soft-delete-customer-wishlists",
  async (input: DeleteCustomerWishlistInput, { container }) => {
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    const customerIds = [...new Set(input.customer_ids.filter(Boolean))];
    if (customerIds.length === 0) {
      return new StepResponse(
        { deleted_wishlist_ids: [] as string[], deleted_item_ids: [] as string[] },
        { wishlistIds: [] as string[], itemIds: [] as string[] },
      );
    }

    const wishlists = await wishlistService.listWishlists(
      { customer_id: customerIds },
      { take: null, select: ["id"] },
    );
    const wishlistIds = wishlists.map((wishlist) => wishlist.id);
    if (wishlistIds.length === 0) {
      return new StepResponse(
        { deleted_wishlist_ids: [] as string[], deleted_item_ids: [] as string[] },
        { wishlistIds: [] as string[], itemIds: [] as string[] },
      );
    }

    const items = await wishlistService.listWishlistItems(
      { wishlist_id: wishlistIds },
      { take: null, select: ["id"] },
    );
    const itemIds = items.map((item) => item.id);

    if (itemIds.length > 0) {
      await wishlistService.softDeleteWishlistItems(itemIds);
    }
    await wishlistService.softDeleteWishlists(wishlistIds);

    return new StepResponse(
      { deleted_wishlist_ids: wishlistIds, deleted_item_ids: itemIds },
      { wishlistIds, itemIds },
    );
  },
  async (deleted, { container }) => {
    if (!deleted || deleted.wishlistIds.length === 0) return;
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    await wishlistService.restoreWishlists(deleted.wishlistIds);
    if (deleted.itemIds.length > 0) {
      await wishlistService.restoreWishlistItems(deleted.itemIds);
    }
  },
);

export const deleteCustomerWishlistWorkflow = createWorkflow(
  "delete-customer-wishlist",
  (input: DeleteCustomerWishlistInput) => {
    const result = softDeleteCustomerWishlistsStep(input);
    return new WorkflowResponse(result);
  },
);
