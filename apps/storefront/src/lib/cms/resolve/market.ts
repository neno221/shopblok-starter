import "server-only";
import type { Messages } from "@shopblok/i18n";
import type { MarketContext } from "../../market-context";
import { listCategories } from "../../medusa/categories";
import { listCollections } from "../../medusa/collections";
import { findProductTagId, listProductIdsOfType } from "../../medusa/product-groups";
import { listProductMetadata, listProductsByIds } from "../../medusa/products";
import { getFeaturedReviews, getProductRatings } from "../../medusa/reviews";
import { searchProducts } from "../../medusa/search";
import { readCategoryContent } from "../catalog";
import { features } from "../features";
import { renderTime } from "../now";
import { CMS_FALLBACK_LOCALE, cmsOrNull } from "../read";
import type { ReviewsPolicyLink } from "../shell";
import type { CatalogReads } from "./catalog";
import type { CommerceContext } from "./commerce";
import type { ReviewsContext } from "./sections";

/**
 * The catalog reads of one market (T64): every search in the market's language and its region's
 * currency, every product priced in its region. The data layer's own cached reads, so the blocks
 * share their entries with the listing pages and are refreshed by the same tags; a category's own
 * picture is its Payload document's (T69), tagged `cms:category:<handle>`.
 */
export function catalogReads({ market, region }: Pick<MarketContext, "market" | "region">) {
  const locale = market.medusaLocale;
  const reads: CatalogReads = {
    search: async ({ filters, sort, limit }) =>
      (
        await searchProducts({
          locale,
          currencyCode: region.currencyCode,
          query: "",
          filters,
          sort,
          page: 1,
          pageSize: limit,
        })
      ).ids,
    products: async (ids) =>
      ids.length === 0 ? [] : listProductsByIds([...ids], { regionId: region.id, locale }),
    categories: () => listCategories(locale),
    collections: () => listCollections(locale),
    // Sorted, so the same products and keys share an entry whatever the editor's order.
    metadata: async (ids, keys) =>
      ids.length === 0 || keys.length === 0
        ? {}
        : listProductMetadata([...ids].sort(), [...new Set(keys)].sort()),
    tagId: (value) => findProductTagId(value),
    typeProductIds: (value) => listProductIdsOfType(value),
    // The synced collections have no drafts, so Draft Mode reads the same document (T69).
    categoryImage: async (handle) =>
      (
        await cmsOrNull(
          readCategoryContent({ market, draft: false }, handle),
          "category tile: its newest product's picture",
        )
      )?.image,
    ratings: async (ids) => {
      if (ids.length === 0) return {};
      const { reviews } = await features({
        market: { language: market.language ?? CMS_FALLBACK_LOCALE },
        draft: false,
      });
      return reviews ? getProductRatings(ids) : {};
    },
  };
  return reads;
}

/** The commerce blocks' context for a market (T64): its catalog, its URLs, the render's time. */
export async function commerceContext(
  context: Pick<MarketContext, "market" | "region" | "hrefs" | "url">,
  messages: Messages,
): Promise<CommerceContext> {
  const words = messages.sections.productCollection;
  return {
    market: context.market.key,
    reads: catalogReads(context),
    hrefs: context.hrefs,
    now: await renderTime(),
    storeHref: context.url("/store"),
    words: {
      empty: { title: words.emptyTitle, text: words.emptyText, action: words.emptyAction },
      recentlyViewed: messages.templates.productDetail.recentlyViewed,
    },
  };
}

/** M8 D163: featured review reads and copy for `testimonials` (`source: "reviews"`). */
export function reviewsContext(
  context: Pick<MarketContext, "market" | "region">,
  messages: Messages,
  policy?: ReviewsPolicyLink,
): ReviewsContext {
  const locale = context.market.medusaLocale;
  const words = messages.sections.testimonials;
  return {
    featured: (filter) => getFeaturedReviews(filter),
    productTitles: async (ids) => {
      if (ids.length === 0) return {};
      const products = await listProductsByIds([...ids], { regionId: context.region.id, locale });
      return Object.fromEntries(products.map((product) => [product.id, product.title]));
    },
    words: {
      verifiedRole: words.verifiedRole,
      verifiedFallback: words.verifiedFallback,
      policyNotice: words.policyNotice,
      policyLink: words.policyLink,
    },
    ...(policy === undefined ? {} : { policy }),
  };
}
