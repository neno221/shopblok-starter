import { z } from "@medusajs/framework/zod";

import { WISHLIST_MAX_ITEMS } from "../../../../../lib/wishlist";

const optionalVariantId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .nullish()
  .transform((value) => value || null);

export const StoreAddWishlistItem = z.object({
  product_id: z.string().trim().min(1).max(128),
  variant_id: optionalVariantId,
});
export type StoreAddWishlistItemType = z.infer<typeof StoreAddWishlistItem>;

export const StoreMergeWishlist = z.object({
  items: z
    .array(
      z.object({
        product_id: z.string().trim().min(1).max(128),
        variant_id: optionalVariantId,
      }),
    )
    .max(WISHLIST_MAX_ITEMS),
});
export type StoreMergeWishlistType = z.infer<typeof StoreMergeWishlist>;
