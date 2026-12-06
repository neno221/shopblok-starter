import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { WISHLIST_MODULE, type WishlistModuleService } from "../../../../../modules/wishlist";

type WithPublishableKey = {
  publishable_key_context?: { sales_channel_ids?: string[] };
};

export function requireSalesChannelContext(req: AuthenticatedMedusaRequest): {
  salesChannelId: string;
  salesChannelIds: string[];
} {
  const salesChannelIds =
    (req as unknown as WithPublishableKey).publishable_key_context?.sales_channel_ids ?? [];
  const salesChannelId = salesChannelIds[0];
  if (!salesChannelId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "No sales channel is associated with this publishable key.",
    );
  }
  return { salesChannelId, salesChannelIds };
}

/**
 * `GET /store/customers/me/wishlist` (D164): returns the signed-in customer's saved products in
 * the publishable key's sales channel, newest first. Never returns `customer_id`.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const customerId = req.auth_context.actor_id;
  const { salesChannelId } = requireSalesChannelContext(req);
  const wishlistService = req.scope.resolve<WishlistModuleService>(WISHLIST_MODULE);

  const wishlists = await wishlistService.listWishlists(
    { customer_id: customerId, sales_channel_id: salesChannelId },
    { take: 1, select: ["id"] },
  );
  if (!wishlists[0]) {
    res.json({ items: [], product_ids: [] });
    return;
  }

  const snapshot = await wishlistService.listOrderedSnapshot(wishlists[0].id);
  res.json(snapshot);
}
