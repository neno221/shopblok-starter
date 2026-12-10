import "server-only";
import { CATALOG_LIFE, cached } from "../cache";
import { getAuthHeaders } from "./cookies";
import { medusaRequest, MedusaRequestError } from "./sdk";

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

export type OwnReviewDto = PublicReviewDto & {
  status: "pending" | "approved" | "rejected";
};

export type OwnReviewResponse = {
  review: OwnReviewDto | null;
  bought: boolean;
};

export type CreateReviewInput = {
  productId: string;
  rating: number;
  title?: string;
  body: string;
  language: string;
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

/**
 * Reads page `pageNum` (>= 2) of a product's reviews only after checking page 1's summary count
 * (already warm from the PDP), so arbitrary out-of-range page numbers never mint `"use cache"`
 * entries (M9 T133, SEC-06).
 */
export async function getBoundedProductReviewsPage(
  productId: string,
  handle: string,
  pageNum: number,
): Promise<ProductReviewsDto | null> {
  if (!Number.isSafeInteger(pageNum) || pageNum < 2) return null;
  const firstPage = await getProductReviews(productId, handle, 1);
  const pageCount = Math.max(1, Math.ceil(firstPage.summary.count / REVIEWS_PAGE_SIZE));
  if (pageNum > pageCount) return null;
  const dto = await getProductReviews(productId, handle, pageNum);
  const currentPageCount = Math.max(1, Math.ceil(dto.summary.count / REVIEWS_PAGE_SIZE));
  return pageNum > currentPageCount ? null : dto;
}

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

async function batchRatings(
  productIds: readonly string[],
  loadChunk: (chunk: readonly string[]) => Promise<Record<string, RatingOverview>>,
): Promise<Record<string, RatingOverview>> {
  const unique = [...new Set(productIds.filter((id) => id !== ""))].sort();
  if (unique.length === 0) return {};
  if (unique.length <= MAX_RATINGS_PRODUCTS) return loadChunk(unique);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += MAX_RATINGS_PRODUCTS) {
    chunks.push(unique.slice(i, i + MAX_RATINGS_PRODUCTS));
  }
  const parts = await Promise.all(chunks.map((chunk) => loadChunk(chunk)));
  return Object.assign({}, ...parts);
}

/**
 * Batched rating averages and counts for product cards (`GET /store/reviews/ratings`), chunked to
 * at most 100 sorted unique ids per request so equal sets share cache entries.
 */
export async function getProductRatings(
  productIds: readonly string[],
): Promise<Record<string, RatingOverview>> {
  return batchRatings(productIds, cachedRatingsChunk);
}

/**
 * Uncached variant of `getProductRatings` for visitor-chosen id subsets such as `/compare?ids=…`
 * so arbitrary product combinations cannot mint unbounded 30-day cache entries (M9 T133, SEC-06).
 */
export async function readProductRatings(
  productIds: readonly string[],
): Promise<Record<string, RatingOverview>> {
  return batchRatings(productIds, fetchRatingsChunk);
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

/**
 * Signed-in customer's own review (if any, including `status`) and whether they bought the
 * product (`GET /store/customers/me/reviews?product_id=...`). Returns `null` when nobody is signed
 * in or the token expired.
 */
export async function getOwnReview(productId: string): Promise<OwnReviewResponse | null> {
  const headers = await getAuthHeaders();
  if (headers === undefined) return null;
  try {
    return await medusaRequest((sdk) =>
      sdk.client.fetch<OwnReviewResponse>("/store/customers/me/reviews", {
        query: { product_id: productId },
        headers,
      }),
    );
  } catch (error) {
    if (error instanceof MedusaRequestError && error.kind === "rejected" && error.status === 401)
      return null;
    throw error;
  }
}

/**
 * Submits a verified-purchase review (`POST /store/customers/me/reviews`, D158, D170).
 * `medusaRequest` attaches `x-shopblok-client` via `signedClientHeader` so Medusa's `"review-write"`
 * limiter enforces per-customer (5/day) and per-IP (20/hr) quotas.
 */
export async function createCustomerReview(input: CreateReviewInput): Promise<OwnReviewDto> {
  const headers = await getAuthHeaders();
  if (headers === undefined) throw new MedusaRequestError("Nobody is signed in", "rejected", 401);
  const { review } = await medusaRequest((sdk) =>
    sdk.client.fetch<{ review: OwnReviewDto }>("/store/customers/me/reviews", {
      method: "POST",
      headers,
      body: {
        product_id: input.productId,
        rating: input.rating,
        ...(input.title === undefined ? {} : { title: input.title }),
        body: input.body,
        language: input.language,
      },
    }),
  );
  return review;
}

/** Soft-deletes the signed-in customer's own review (`DELETE /store/customers/me/reviews/:id`, D158). */
export async function deleteOwnReview(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  if (headers === undefined) throw new MedusaRequestError("Nobody is signed in", "rejected", 401);
  await medusaRequest((sdk) =>
    sdk.client.fetch(`/store/customers/me/reviews/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers,
    }),
  );
}
