import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";

import { deleteReviewsByScopeWorkflow } from "../workflows/reviews";

/** Extracts string IDs from either `{ id: string | string[] }` or `{ id: string }[]`. */
export function extractEventIds(data: unknown): string[] {
  const items = Array.isArray(data) ? data : [data];
  const ids: string[] = [];
  for (const item of items) {
    const raw = (item as { id?: unknown } | null | undefined)?.id;
    for (const id of Array.isArray(raw) ? raw : [raw]) {
      if (typeof id === "string" && id !== "") {
        ids.push(id);
      }
    }
  }
  return [...new Set(ids)];
}

/**
 * Deletes reviews when a customer account or product is deleted (D158, §0 3g),
 * emitting `shopblok.review.changed` if any deleted review was `approved`.
 */
export default async function reviewCascadeDelete({
  event: { name, data },
  container,
}: SubscriberArgs<{ id?: string | string[] } | { id?: string }[]>) {
  const ids = extractEventIds(data);
  if (ids.length === 0) return;

  await deleteReviewsByScopeWorkflow(container).run({
    input: name === "customer.deleted" ? { customer_ids: ids } : { product_ids: ids },
  });
}

export const config: SubscriberConfig = {
  event: ["customer.deleted", "product.deleted"],
};
