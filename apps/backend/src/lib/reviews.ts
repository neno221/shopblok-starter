import type { ReviewStatus } from "../modules/reviews/models/review";

export const REVIEW_PAGE_SIZE = 6;
export const MAX_RATINGS_PRODUCTS = 100;
export const MAX_FEATURED_REVIEWS = 12;
export const REVIEW_TITLE_MAX_LENGTH = 120;
export const REVIEW_BODY_MIN_LENGTH = 20;
export const REVIEW_BODY_MAX_LENGTH = 4000;

export const REVIEW_CHANGED_EVENT = "shopblok.review.changed";
export const NON_BUYER_MESSAGE = "Only customers who bought this product can review it.";

export type ReviewRecord = {
  id: string;
  product_id: string;
  customer_id: string;
  rating: number;
  title?: string | null;
  body: string;
  language: string;
  author_name: string;
  verified_purchase: boolean;
  status: ReviewStatus;
  featured: boolean;
  created_at: Date | string;
  updated_at?: Date | string;
};

/**
 * Store-facing projection of an approved review.
 * Never includes `customer_id` or `email` (D158).
 */
export type PublicReview = {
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

/**
 * Customer's own review projection (`/store/customers/me/reviews`).
 * Still omits `customer_id` and `email` (D158).
 */
export type OwnReview = PublicReview & {
  status: ReviewStatus;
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

export type OrderForPurchaseCheck = {
  status?: string | null;
  is_draft_order?: boolean | null;
  canceled_at?: Date | string | null;
  items?: ({ product_id?: string | null; variant_id?: string | null } | null)[] | null;
};

/**
 * Formats `"First L."` at write time from the customer's name (D158).
 * Never falls back to an e-mail address.
 */
export function formatAuthorName(firstName?: string | null, lastName?: string | null): string {
  const first = (firstName ?? "").trim();
  const last = (lastName ?? "").trim();
  if (first && last) {
    const initial = [...last][0]?.toUpperCase();
    return initial ? `${first} ${initial}.` : first;
  }
  if (first) return first;
  return "Customer";
}

/**
 * Returns the 2-letter ISO language code when `raw` matches a store locale's language,
 * or `undefined` otherwise (D158).
 */
export function normalizeReviewLanguage(
  raw: string | undefined,
  storeLocales: readonly string[],
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const code = raw.trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return undefined;
  const supported = new Set(
    storeLocales.map((locale) => locale.split("-")[0]?.toLowerCase() ?? "").filter(Boolean),
  );
  return supported.has(code) ? code : undefined;
}

/** Extracts the default 2-letter ISO language code from a request locale or store locales. */
export function defaultReviewLanguage(
  requestLocale: string | undefined,
  storeLocales: readonly string[],
): string {
  const fromRequest = requestLocale?.split("-")[0]?.toLowerCase();
  const valid = normalizeReviewLanguage(fromRequest, storeLocales);
  if (valid) return valid;
  const firstStore = storeLocales[0]?.split("-")[0]?.toLowerCase();
  return firstStore && /^[a-z]{2}$/.test(firstStore) ? firstStore : "en";
}

/** Rounds a rating average to 2 decimal places (`0` when `count === 0`). */
export function roundRatingAverage(sum: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((sum / count) * 100) / 100;
}

/** Builds a 5-row rating summary (stars 5 down to 1) matching `@shopblok/registry`'s contract. */
export function buildRatingSummary(countsByStar: ReadonlyMap<number, number>): RatingSummary {
  const distribution: RatingDistributionRow[] = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: countsByStar.get(stars) ?? 0,
  }));
  const count = distribution.reduce((total, row) => total + row.count, 0);
  const weighted = distribution.reduce((total, row) => total + row.stars * row.count, 0);
  return {
    average: roundRatingAverage(weighted, count),
    count,
    distribution,
  };
}

function isoDate(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

/** Projects a review row to its store-public fields (explicit allowlist, no PII). */
export function toPublicReview(
  row: Pick<
    ReviewRecord,
    | "id"
    | "product_id"
    | "rating"
    | "title"
    | "body"
    | "language"
    | "author_name"
    | "verified_purchase"
    | "created_at"
  >,
): PublicReview {
  return {
    id: row.id,
    product_id: row.product_id,
    rating: Number(row.rating),
    title: row.title ?? null,
    body: row.body,
    language: row.language,
    author_name: row.author_name,
    verified_purchase: Boolean(row.verified_purchase),
    created_at: isoDate(row.created_at),
  };
}

/** Projects a review row to the author's own store view (includes `status`, no PII). */
export function toOwnReview(
  row: Pick<
    ReviewRecord,
    | "id"
    | "product_id"
    | "rating"
    | "title"
    | "body"
    | "language"
    | "author_name"
    | "verified_purchase"
    | "status"
    | "created_at"
  >,
): OwnReview {
  return {
    ...toPublicReview(row),
    status: row.status,
  };
}

/**
 * True when any non-canceled, non-draft order of the customer holds `productId`
 * (or any of `productVariantIds`, D158). Returns do not undo the purchase.
 */
export function hasPurchasedProduct(
  orders: readonly OrderForPurchaseCheck[],
  productId: string,
  productVariantIds: ReadonlySet<string> = new Set(),
): boolean {
  for (const order of orders) {
    if (order.is_draft_order === true) continue;
    if (order.status === "draft" || order.status === "canceled") continue;
    if (order.canceled_at != null) continue;
    for (const item of order.items ?? []) {
      if (!item) continue;
      if (item.product_id === productId) return true;
      if (item.variant_id && productVariantIds.has(item.variant_id)) return true;
    }
  }
  return false;
}

export type GraphQuery = {
  graph: (input: {
    entity: string;
    fields: string[];
    filters?: Record<string, unknown>;
    pagination?: { skip?: number; take?: number; order?: Record<string, "ASC" | "DESC"> };
  }) => Promise<{ data: unknown[]; metadata?: { count?: number; skip?: number; take?: number } }>;
};

export type ProductVisibilityStub = {
  id: string;
  status?: string;
  collection_id?: string | null;
  sales_channels?: ({ id?: string } | null)[] | null;
};

const QUERY_PAGE_SIZE = 100;

/**
 * True when `product` is published and available in at least one of `channelIds`
 * (or when `channelIds` is empty).
 */
export function isVisibleProduct(
  product: ProductVisibilityStub | null | undefined,
  channelIds: readonly string[],
): boolean {
  if (!product || product.status !== "published") return false;
  if (channelIds.length === 0) return true;
  return (product.sales_channels ?? []).some(
    (channel) => channel?.id && channelIds.includes(channel.id),
  );
}

/**
 * Paginates customer orders through `query.graph` (`take: 100`) until a qualifying
 * purchase of `productId` (or any variant in `productVariantIds`) is found or exhausted.
 */
export async function hasCustomerPurchasedProduct(
  query: GraphQuery,
  customerId: string,
  productId: string,
  productVariantIds: ReadonlySet<string> = new Set(),
): Promise<boolean> {
  for (let skip = 0; ; skip += QUERY_PAGE_SIZE) {
    const { data, metadata } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "status",
        "is_draft_order",
        "canceled_at",
        "items.product_id",
        "items.variant_id",
      ],
      filters: { customer_id: customerId },
      pagination: { skip, take: QUERY_PAGE_SIZE },
    });
    const orders = data as OrderForPurchaseCheck[];
    if (hasPurchasedProduct(orders, productId, productVariantIds)) {
      return true;
    }
    if (orders.length < QUERY_PAGE_SIZE) {
      return false;
    }
    if (metadata?.count !== undefined && skip + orders.length >= metadata.count) {
      return false;
    }
  }
}

/**
 * Paginates published products through `query.graph` (`take: 100`) and returns IDs visible
 * in `channelIds` matching optional `productId` / `collectionId` filters.
 */
export async function listVisiblePublishedProductIds(
  query: GraphQuery,
  filters: { productId?: string; collectionId?: string; channelIds: readonly string[] },
): Promise<string[]> {
  const ids: string[] = [];
  for (let skip = 0; ; skip += QUERY_PAGE_SIZE) {
    const { data, metadata } = await query.graph({
      entity: "product",
      fields: ["id", "status", "sales_channels.id"],
      filters: {
        status: "published",
        ...(filters.productId !== undefined ? { id: filters.productId } : {}),
        ...(filters.collectionId !== undefined ? { collection_id: filters.collectionId } : {}),
      },
      pagination: { skip, take: QUERY_PAGE_SIZE },
    });
    const products = data as ProductVisibilityStub[];
    for (const product of products) {
      if (isVisibleProduct(product, filters.channelIds)) {
        ids.push(product.id);
      }
    }
    if (products.length < QUERY_PAGE_SIZE) {
      return ids;
    }
    if (metadata?.count !== undefined && skip + products.length >= metadata.count) {
      return ids;
    }
  }
}

/**
 * Storefront-visible state changes only when a review enters or leaves `approved`,
 * or changes `featured` while `approved` (D159).
 */
export function shouldEmitReviewChanged(
  before: { status: ReviewStatus; featured: boolean },
  after: { status: ReviewStatus; featured: boolean },
): boolean {
  const wasApproved = before.status === "approved";
  const isApproved = after.status === "approved";
  if (wasApproved !== isApproved) return true;
  return isApproved && before.featured !== after.featured;
}
