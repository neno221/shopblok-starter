import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { removeWishlistItemWorkflow } from "../../../../../../../workflows/wishlist";
import { requireSalesChannelContext } from "../../route";

/**
 * `DELETE /store/customers/me/wishlist/items/:product_id` (D164, D170): removes a product from
 * the signed-in customer's wishlist, returning 404 when absent.
 */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const customerId = req.auth_context.actor_id;
  const { salesChannelId } = requireSalesChannelContext(req);
  const productId = req.params.product_id?.trim();

  if (!productId) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Missing product_id parameter.");
  }

  const { result } = await removeWishlistItemWorkflow(req.scope).run({
    input: {
      customer_id: customerId,
      sales_channel_id: salesChannelId,
      product_id: productId,
    },
  });

  res.status(200).json(result);
}
