import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";

import { deleteCustomerWishlistWorkflow } from "../workflows/wishlist";
import { extractEventIds } from "./review-cascade-delete";

/**
 * Deletes wishlists and their items when a customer account is deleted (D164).
 */
export default async function customerDeletedWishlist({
  event: { data },
  container,
}: SubscriberArgs<{ id?: string | string[] } | { id?: string }[]>) {
  const customerIds = extractEventIds(data);
  if (customerIds.length === 0) return;

  await deleteCustomerWishlistWorkflow(container).run({
    input: { customer_ids: customerIds },
  });
}

export const config: SubscriberConfig = {
  event: ["customer.deleted"],
};
