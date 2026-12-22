import "server-only";
import type { Messages } from "@shopblok/i18n";
import { readProductContent } from "./cms/catalog";
import type { ProductContent } from "./cms/catalog-content";
import { cmsOrNull } from "./cms/read";
import type { MarketContext } from "./market-context";
import { listCategories, type CategoryNode } from "./medusa/categories";
import { getProduct } from "./medusa/products";
import { getSaleEnds } from "./medusa/sale-ends";
import { PLACEHOLDER_HANDLE } from "./prerender";
import { toProductDetail } from "./view-models/product";
import { withShopPictures } from "./view-models/product-pictures";

// The product as a market shows it (T49, T69; PR 120 review, item 4): Medusa's product in the
// market's region and language, the shop's content on it from Payload (its rich description, its
// pictures after Medusa's), and the view model with those pictures. The product page and the quick
// view's route (`/next/quick-view`, T83) both read it here, so they agree on what is a 404: the
// stand-in's placeholder (asking Medusa nothing, D10), a handle Medusa does not have, and a product
// with no price in the region.

export type MarketProduct = {
  product: NonNullable<Awaited<ReturnType<typeof getProduct>>>;
  /** The view model, with the shop's pictures after Medusa's. */
  detail: NonNullable<ReturnType<typeof toProductDetail>>;
  /** The shop's content on the product (T69); `null` without one. */
  content: ProductContent | null;
};

/** The product `handle` in the market of `context`, or `null` for a 404. */
export async function readMarketProduct(
  context: MarketContext,
  messages: Messages,
  handle: string,
  { draft, from }: { draft: boolean; from: string },
): Promise<MarketProduct | null> {
  if (handle === "" || handle === PLACEHOLDER_HANDLE) return null;
  const { market } = context;
  const [product, content, categories] = await Promise.all([
    getProduct(handle, { regionId: context.region.id, locale: market.medusaLocale }),
    cmsOrNull(readProductContent({ market, draft }, handle), `${from}: Medusa's text alone`),
    // As in the shell (`getShellData`), a failed read costs the links to the categories, not the
    // page. `cached()` keeps nothing of a call that throws, so the next one asks again.
    listCategories(market.medusaLocale).catch((error: unknown): CategoryNode[] => {
      console.warn(
        `${from}: no category breadcrumb for ${handle} (${error instanceof Error ? error.message : String(error)})`,
      );
      return [];
    }),
  ]);
  if (product === null) return null;
  const detail = toProductDetail(product, {
    hrefs: context.hrefs,
    home: { label: messages.templates.productDetail.home, href: context.url("/") },
    categories,
  });
  if (detail === null) return null;
  return { product, detail: withShopPictures(detail, content?.gallery ?? []), content };
}

/**
 * The day each variant's sale price ends, by the variant's id (M7 D147, T110): the JSON-LD's
 * `priceValidUntil` (`productJsonLd`), as Google's ISO 8601 date (`2027-01-31`, the end's UTC day).
 * A regular price, a sale without an end, or a Medusa that does not answer gives none: the offer
 * is still valid structured data without it, and the page must not fail for it.
 */
export async function priceValidUntil(
  product: MarketProduct["product"],
): Promise<Record<string, string>> {
  const lists = [...new Set(product.variants.flatMap((v) => v.saleListId ?? []))].sort();
  if (lists.length === 0) return {};
  let ends: Record<string, string>;
  try {
    ends = await getSaleEnds(lists);
  } catch (error) {
    console.warn(
      `product page: no priceValidUntil for ${product.handle} (${error instanceof Error ? error.message : String(error)})`,
    );
    return {};
  }
  return Object.fromEntries(
    product.variants.flatMap((variant) => {
      const end = variant.saleListId === null ? undefined : ends[variant.saleListId];
      return end === undefined ? [] : [[variant.id, end.slice(0, 10)]];
    }),
  );
}
