import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { clientOf } from "../../../lib/rate-limit/middleware";
import { WISHLIST_MODULE, type WishlistModuleService } from "../../../modules/wishlist";

/**
 * `GET /shopblok/wishlist-health` (M8 T125): signed internal health check for `doctor --online`
 * verifying that both `wishlist` and `wishlist_item` tables are migrated.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const client = clientOf(req);
  if (!client.signed) {
    res.status(403).json({ type: "not_allowed", message: "Only the storefront's server may ask." });
    return;
  }
  const wishlistService = req.scope.resolve<WishlistModuleService>(WISHLIST_MODULE);
  await wishlistService.checkTables();
  res.status(200).json({ ok: true, tables: ["wishlist", "wishlist_item"] });
}
