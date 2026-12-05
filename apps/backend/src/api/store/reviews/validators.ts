import { z } from "@medusajs/framework/zod";

import {
  MAX_FEATURED_REVIEWS,
  MAX_RATINGS_PRODUCTS,
  REVIEW_BODY_MAX_LENGTH,
  REVIEW_BODY_MIN_LENGTH,
  REVIEW_PAGE_SIZE,
  REVIEW_TITLE_MAX_LENGTH,
} from "../../../lib/reviews";

export const storeProductReviewsQueryConfig = {
  defaults: [
    "id",
    "product_id",
    "rating",
    "title",
    "body",
    "language",
    "author_name",
    "verified_purchase",
    "created_at",
  ],
  allowed: [
    "id",
    "product_id",
    "rating",
    "title",
    "body",
    "language",
    "author_name",
    "verified_purchase",
    "created_at",
  ],
  defaultLimit: REVIEW_PAGE_SIZE,
  isList: true,
};

export const StoreListProductReviews = z.object({
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(24).optional(),
  fields: z.string().optional(),
});
export type StoreListProductReviewsType = z.infer<typeof StoreListProductReviews>;

export const StoreGetRatings = z.object({
  product_id: z
    .union([
      z.string().min(1).max(128),
      z.array(z.string().min(1).max(128)).max(MAX_RATINGS_PRODUCTS),
    ])
    .optional(),
});
export type StoreGetRatingsType = z.infer<typeof StoreGetRatings>;

export const StoreListFeaturedReviews = z.object({
  product_id: z.string().min(1).max(128).optional(),
  category_id: z.string().min(1).max(128).optional(),
  collection_id: z.string().min(1).max(128).optional(),
  min_rating: z.coerce.number().int().min(1).max(5).optional(),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2}$/i)
    .transform((value) => value.toLowerCase())
    .optional(),
  limit: z.coerce.number().int().min(1).max(MAX_FEATURED_REVIEWS).optional(),
});
export type StoreListFeaturedReviewsType = z.infer<typeof StoreListFeaturedReviews>;

export const StoreGetOwnReview = z.object({
  product_id: z.string().min(1).max(128),
});
export type StoreGetOwnReviewType = z.infer<typeof StoreGetOwnReview>;

export const StoreCreateReview = z.object({
  product_id: z.string().min(1).max(128),
  rating: z.coerce.number().int().min(1).max(5),
  title: z
    .string()
    .trim()
    .max(REVIEW_TITLE_MAX_LENGTH)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null)),
  body: z.string().trim().min(REVIEW_BODY_MIN_LENGTH).max(REVIEW_BODY_MAX_LENGTH),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2}$/i)
    .transform((value) => value.toLowerCase())
    .optional(),
});
export type StoreCreateReviewType = z.infer<typeof StoreCreateReview>;
