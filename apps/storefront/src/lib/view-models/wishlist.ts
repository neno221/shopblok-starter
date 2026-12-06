import type { PickChoice, WishlistEntry } from "@shopblok/registry/contracts";
import type { ProductDto } from "../medusa/products";
import type { Hrefs } from "./common";
import { toImages, toPriceSummary } from "./product";

export type WishlistSourceItem = {
  productId: string;
  variantId?: string | null;
};

/**
 * Maps saved wishlist items + live Medusa products (in the market's region and locale) to
 * `WishlistEntry[]`. Missing, unpublished, or unpriced products become `availableInMarket: false`
 * so the page renders "No longer available" with a Remove control instead of dropping them.
 */
export function toWishlistEntries(
  items: readonly WishlistSourceItem[],
  products: readonly ProductDto[],
  context: { hrefs: Pick<Hrefs, "product">; url: (path: string) => string },
  unavailableLabel: string,
  maxItems = 100,
): WishlistEntry[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  const seen = new Set<string>();
  const entries: WishlistEntry[] = [];
  const storeHref = context.url("/store");

  for (const item of items) {
    if (seen.has(item.productId)) continue;
    seen.add(item.productId);
    const product = byId.get(item.productId);
    const summary = product === undefined ? null : toPriceSummary(product.variants);
    if (product === undefined || summary === null) {
      entries.push({
        id: item.productId,
        title: product?.title ?? unavailableLabel,
        href: storeHref,
        choices: [],
        availableInMarket: false,
        inStock: false,
      });
    } else {
      const pricedVariants = product.variants.filter((variant) => variant.price !== null);
      const availableVariants = pricedVariants.filter((variant) => variant.available);
      const choices: PickChoice[] = availableVariants.map((variant) => ({
        variantId: variant.id,
        label: variant.title,
      }));
      const chosen = item.variantId
        ? availableVariants.find((variant) => variant.id === item.variantId)
        : undefined;
      const chosenPrice = chosen ? toPriceSummary([chosen]) : null;
      const image = toImages(product)[0];
      entries.push({
        id: product.id,
        title: product.title,
        href: context.hrefs.product(product.handle),
        ...(image === undefined ? {} : { image }),
        price: chosenPrice ?? summary,
        ...(chosen !== undefined
          ? { chosenVariantId: chosen.id, chosenVariantLabel: chosen.title }
          : {}),
        choices,
        availableInMarket: true,
        inStock: availableVariants.length > 0,
      });
    }
    if (entries.length >= maxItems) break;
  }

  return entries;
}
