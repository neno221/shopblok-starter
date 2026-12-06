import { defineLink } from "@medusajs/framework/utils";
import ProductModule from "@medusajs/medusa/product";

import WishlistModule from "../modules/wishlist";

/**
 * Read-only module link from `wishlist_item.product_id` to `product.id` (D157, D164).
 */
export default defineLink(
  {
    linkable: WishlistModule.linkable.wishlistItem,
    field: "product_id",
  },
  ProductModule.linkable.product,
  {
    readOnly: true,
  },
);
