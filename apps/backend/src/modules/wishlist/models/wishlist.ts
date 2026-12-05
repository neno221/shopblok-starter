import { model } from "@medusajs/framework/utils";

import WishlistItem from "./wishlist-item";

/**
 * Customer wishlist scoped by `(customer_id, sales_channel_id)` (D157, D164).
 *
 * Uses a partial unique index (`WHERE deleted_at IS NULL`) so soft-deleted wishlists
 * (e.g. after account deletion) do not block future records.
 */
const Wishlist = model
  .define("wishlist", {
    id: model.id({ prefix: "wish" }).primaryKey(),
    customer_id: model.text(),
    sales_channel_id: model.text(),
    items: model.hasMany(() => WishlistItem, { mappedBy: "wishlist" }),
  })
  .indexes([
    {
      on: ["customer_id", "sales_channel_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ]);

export default Wishlist;
