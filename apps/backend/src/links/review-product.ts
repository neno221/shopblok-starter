import { defineLink } from "@medusajs/framework/utils";
import ProductModule from "@medusajs/medusa/product";

import ReviewsModule from "../modules/reviews";

/**
 * Read-only module link from `review.product_id` to `product.id` (D157).
 * Allows Query (`query.graph`) to traverse `review -> product` without storing a link table.
 */
export default defineLink(
  {
    linkable: ReviewsModule.linkable.review,
    field: "product_id",
  },
  ProductModule.linkable.product,
  {
    readOnly: true,
  },
);
