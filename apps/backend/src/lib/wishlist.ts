export const WISHLIST_MAX_ITEMS = 100;

export type WishlistItemDto = {
  product_id: string;
  variant_id: string | null;
  created_at: string;
};

export type WishlistItemRow = {
  id: string;
  product_id: string;
  variant_id: string | null;
  created_at: Date | string;
};

export type WishlistMergeCandidate = {
  product_id: string;
  variant_id?: string | null;
};

/** Maps an internal wishlist item row to its public storefront DTO (never leaking customer_id). */
export function toPublicWishlistItem(row: WishlistItemRow): WishlistItemDto {
  const createdAt =
    row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at);
  return {
    product_id: row.product_id,
    variant_id: row.variant_id ?? null,
    created_at: createdAt,
  };
}

/** Sorts wishlist item rows newest-first by `created_at` descending, then `id` descending. */
export function sortWishlistItemsNewestFirst<T extends { id: string; created_at: Date | string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    const timeA = a.created_at instanceof Date ? a.created_at.getTime() : Date.parse(a.created_at);
    const timeB = b.created_at instanceof Date ? b.created_at.getTime() : Date.parse(b.created_at);
    if (timeA !== timeB) return timeB - timeA;
    return b.id.localeCompare(a.id);
  });
}

/**
 * Deduplicates incoming guest wishlist items (preserving newest-first order), drops any
 * `product_id` already present in `existingProductIds`, and caps additions so total items never
 * exceed `maxItems`.
 */
export function prepareWishlistMergeAdditions(
  existingProductIds: ReadonlySet<string>,
  incoming: readonly WishlistMergeCandidate[],
  maxItems: number = WISHLIST_MAX_ITEMS,
): { product_id: string; variant_id: string | null }[] {
  const remaining = Math.max(0, maxItems - existingProductIds.size);
  if (remaining === 0) return [];

  const seen = new Set<string>(existingProductIds);
  const additions: { product_id: string; variant_id: string | null }[] = [];

  for (const entry of incoming) {
    const productId = entry.product_id.trim();
    if (productId === "" || seen.has(productId)) continue;
    seen.add(productId);
    const variantId =
      typeof entry.variant_id === "string" && entry.variant_id.trim() !== ""
        ? entry.variant_id.trim()
        : null;
    additions.push({ product_id: productId, variant_id: variantId });
    if (additions.length >= remaining) break;
  }

  return additions;
}
