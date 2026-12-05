import "server-only";
import { CATALOG_LIFE, cached } from "../cache";
import { medusaRequest } from "./sdk";

/** Reviews per page on the product page and `/products/[handle]/reviews/[page]` (D159). */
export const REVIEWS_PAGE_SIZE = 6;

/** Maximum product ids per `GET /store/reviews/ratings` call (matches backend validator). */
export const MAX_RATINGS_PRODUCTS = 100;

export type PublicReviewDto = {
  id: string;
  product_id: string;
  rating: number;
  title: string | null;
  body: string;
  language: string;
  author_name: string;
  verified_purchase: boolean;
  created_at: string;
};

export type RatingOverview = {
  average: number;
  count: number;
};

export type RatingDistributionRow = {
  stars: number;
  count: number;
};

export type RatingSummary = RatingOverview & {
  distribution: RatingDistributionRow[];
};

export type ProductReviewsDto = {
  reviews: PublicReviewDto[];
  summary: RatingSummary;
  count: number;
  offset: number;
  limit: number;
};

export type FeaturedReviewsFilter = {
  productId?: string;
  categoryId?: string;
  collectionId?: string;
  minRating?: number;
  language?: string;
  limit?: number;
};

async function fetchProductReviews(
  productId: string,
  _handle: string,
  page: number,
): Promise<ProductReviewsDto> {
  const safePage = Math.max(1, Math.floor(page));
  const offset = (safePage - 1) * REVIEWS_PAGE_SIZE;
  return medusaRequest((sdk) =>
    sdk.client.fetch<ProductReviewsDto>(
      `/store/products/${encodeURIComponent(productId)}/reviews`,
      { query: { offset, limit: REVIEWS_PAGE_SIZE } },
    ),
  );
}

/**
 * Approved reviews and rating summary for one product page (`GET /store/products/:id/reviews`).
 * Tagged `product:{handle}` only (D159), never `"reviews"`, so moderating one product does not
 * mark every product page stale.
 */
export const getProductReviews = cached(fetchProductReviews, {
  name: "medusa:reviews:product",
  tags: [],
  tagsFor: (_productId, handle) => [`product:${handle}`],
  life: CATALOG_LIFE,
});

async function fetchRatingsChunk(
  sortedIds: readonly string[],
): Promise<Record<string, RatingOverview>> {
  const { ratings } = await medusaRequest((sdk) =>
    sdk.client.fetch<{ ratings: Record<string, RatingOverview> }>("/store/reviews/ratings", {
      query: { product_id: [...sortedIds] },
    }),
  );
  return ratings;
}

const cachedRatingsChunk = cached(fetchRatingsChunk, {
  name: "medusa:reviews:ratings",
  tags: ["reviews"],
  life: CATALOG_LIFE,
});

/**
 * Batched rating averages and counts for product cards (`GET /store/reviews/ratings`), chunked to
 * at most 100 sorted unique ids per request so equal sets share cache entries.
 */
export async function getProductRatings(
  productIds: readonly string[],
): Promise<Record<string, RatingOverview>> {
  const unique = [...new Set(productIds.filter((id) => id !== ""))].sort();
  if (unique.length === 0) return {};
  if (unique.length <= MAX_RATINGS_PRODUCTS) return cachedRatingsChunk(unique);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += MAX_RATINGS_PRODUCTS) {
    chunks.push(unique.slice(i, i + MAX_RATINGS_PRODUCTS));
  }
  const parts = await Promise.all(chunks.map((chunk) => cachedRatingsChunk(chunk)));
  return Object.assign({}, ...parts);
}

async function fetchFeaturedReviews(
  filters: FeaturedReviewsFilter = {},
): Promise<PublicReviewDto[]> {
  const query: Record<string, string | number> = {};
  if (filters.productId !== undefined) query["product_id"] = filters.productId;
  if (filters.categoryId !== undefined) query["category_id"] = filters.categoryId;
  if (filters.collectionId !== undefined) query["collection_id"] = filters.collectionId;
  if (filters.minRating !== undefined) query["min_rating"] = filters.minRating;
  if (filters.language !== undefined) query["language"] = filters.language;
  if (filters.limit !== undefined) query["limit"] = filters.limit;
  const { reviews } = await medusaRequest((sdk) =>
    sdk.client.fetch<{ reviews: PublicReviewDto[] }>("/store/reviews", { query }),
  );
  return reviews;
}

/** Approved reviews marked `featured` for `testimonials` blocks (`GET /store/reviews`, D159, D163). */
export const getFeaturedReviews = cached(fetchFeaturedReviews, {
  name: "medusa:reviews:featured",
  tags: ["reviews"],
  life: CATALOG_LIFE,
});
