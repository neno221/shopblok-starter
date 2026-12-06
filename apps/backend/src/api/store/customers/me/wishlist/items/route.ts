import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { addWishlistItemWorkflow } from "../../../../../../workflows/wishlist";
import { requireSalesChannelContext } from "../route";
import type { StoreAddWishlistItemType } from "../validators";

/**
 * `POST /store/customers/me/wishlist/items` (D164, D170): adds a published product in the key's
 * sales channel to the signed-in customer's wishlist (idempotent on `product_id`, max 100 items).
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StoreAddWishlistItemType>,
  res: MedusaResponse,
) {
  const customerId = req.auth_context.actor_id;
  const { salesChannelId, salesChannelIds } = requireSalesChannelContext(req);
  const { product_id, variant_id } = req.validatedBody;

  const { result } = await addWishlistItemWorkflow(req.scope).run({
    input: {
      customer_id: customerId,
      sales_channel_id: salesChannelId,
      sales_channel_ids: salesChannelIds,
      product_id,
      variant_id,
    },
  });

  res.status(201).json(result);
}
