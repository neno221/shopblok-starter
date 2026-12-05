import { defineLink } from "@medusajs/framework/utils";
import CustomerModule from "@medusajs/medusa/customer";

import WishlistModule from "../modules/wishlist";

/**
 * Read-only module link from `wishlist.customer_id` to `customer.id` (D157, D164).
 */
export default defineLink(
  {
    linkable: WishlistModule.linkable.wishlist,
    field: "customer_id",
  },
  CustomerModule.linkable.customer,
  {
    readOnly: true,
  },
);
