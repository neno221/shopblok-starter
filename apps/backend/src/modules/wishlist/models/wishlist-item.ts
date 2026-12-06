import { model } from "@medusajs/framework/utils";

import Wishlist from "./wishlist";

/**
 * Product saved in a customer's wishlist (D164).
 *
 * Product-scoped (`(wishlist_id, product_id)` partial unique index `WHERE deleted_at IS NULL`),
 * optionally recording the chosen `variant_id` from the product page.
 */
const WishlistItem = model
  .define("wishlist_item", {
    id: model.id({ prefix: "witem" }).primaryKey(),
    product_id: model.text(),
    variant_id: model.text().nullable(),
    wishlist: model.belongsTo(() => Wishlist, { mappedBy: "items" }),
  })
  .indexes([
    {
      on: ["wishlist_id", "product_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ]);

export default WishlistItem;
