import "server-only";
import type { Messages } from "@shopblok/i18n";
import type { WishlistEntry } from "@shopblok/registry/contracts";
import type { MarketContext } from "./market-context";
import { readProductsByIds } from "./medusa/products";
import type { WishlistItemDto } from "./medusa/wishlist";
import { toWishlistEntries, type WishlistSourceItem } from "./view-models/wishlist";

/**
 * Resolves live product data (uncached, in the market's region and locale) for wishlist items.
 * Missing, unpublished, or unpriced products become `availableInMarket: false` entries.
 */
export async function resolveWishlistEntries(
  items: readonly (WishlistItemDto | WishlistSourceItem)[],
  context: Pick<MarketContext, "region" | "market" | "hrefs" | "url">,
  messages: Pick<Messages, "templates">,
): Promise<WishlistEntry[]> {
  if (items.length === 0) return [];
  const productIds = [...new Set(items.map((item) => item.productId))];
  const products = await readProductsByIds(productIds, {
    regionId: context.region.id,
    locale: context.market.medusaLocale,
  });
  return toWishlistEntries(items, products, context, messages.templates.wishlist.unavailable);
}
