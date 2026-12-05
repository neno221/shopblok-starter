import { z } from "@medusajs/framework/zod";

import { REVIEW_STATUSES } from "../../../modules/reviews/models/review";

export const adminReviewsQueryConfig = {
  defaults: [
    "id",
    "product_id",
    "customer_id",
    "rating",
    "title",
    "body",
    "language",
    "author_name",
    "verified_purchase",
    "status",
    "featured",
    "created_at",
    "updated_at",
    "product.id",
    "product.title",
    "product.handle",
  ],
  allowed: [
    "id",
    "product_id",
    "customer_id",
    "rating",
    "title",
    "body",
    "language",
    "author_name",
    "verified_purchase",
    "status",
    "featured",
    "created_at",
    "updated_at",
    "product.id",
    "product.title",
    "product.handle",
  ],
  defaultLimit: 20,
  isList: true,
};

export const AdminListReviews = z.object({
  status: z.enum(REVIEW_STATUSES).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  product_id: z.string().min(1).max(128).optional(),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2}$/i)
    .transform((value) => value.toLowerCase())
    .optional(),
  featured: z
    .preprocess(
      (value) => (value === "true" ? true : value === "false" ? false : value),
      z.boolean(),
    )
    .optional(),
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  fields: z.string().optional(),
  order: z.string().optional(),
});
export type AdminListReviewsType = z.infer<typeof AdminListReviews>;

export const AdminModerateReview = z
  .object({
    status: z.enum(REVIEW_STATUSES).optional(),
    featured: z.boolean().optional(),
  })
  .refine((body) => body.status !== undefined || body.featured !== undefined, {
    message: "Provide status or featured",
  });
export type AdminModerateReviewType = z.infer<typeof AdminModerateReview>;

export const AdminBatchModerateReviews = z
  .object({
    ids: z.array(z.string().min(1).max(128)).min(1).max(100),
    status: z.enum(REVIEW_STATUSES).optional(),
    featured: z.boolean().optional(),
  })
  .refine((body) => body.status !== undefined || body.featured !== undefined, {
    message: "Provide status or featured",
  });
export type AdminBatchModerateReviewsType = z.infer<typeof AdminBatchModerateReviews>;
