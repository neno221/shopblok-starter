import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { mergeWishlistWorkflow } from "../../../../../../workflows/wishlist";
import { requireSalesChannelContext } from "../route";
import type { StoreMergeWishlistType } from "../validators";

/**
 * `POST /store/customers/me/wishlist/merge` (D164, D170): merges guest wishlist items into the
 * signed-in customer's wishlist, filtering to published products in the key's sales channels,
 * deduplicating, and capping at 100 items.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StoreMergeWishlistType>,
  res: MedusaResponse,
) {
  const customerId = req.auth_context.actor_id;
  const { salesChannelId, salesChannelIds } = requireSalesChannelContext(req);

  const { result } = await mergeWishlistWorkflow(req.scope).run({
    input: {
      customer_id: customerId,
      sales_channel_id: salesChannelId,
      sales_channel_ids: salesChannelIds,
      items: req.validatedBody.items,
    },
  });

  res.status(200).json(result);
}
