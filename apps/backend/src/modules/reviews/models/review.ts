import { model } from "@medusajs/framework/utils";

/**
 * Allowed moderation states for a customer review (D158).
 * Every customer submission starts as `pending` until staff approve or reject it.
 */
export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * Product review stored in Medusa only (D157, D158).
 *
 * Uniqueness on `(product_id, customer_id)` uses a partial unique index (`WHERE deleted_at IS NULL`)
 * so a customer who deletes their own review can write a fresh one.
 */
const Review = model
  .define("review", {
    id: model.id({ prefix: "rev" }).primaryKey(),
    product_id: model.text().searchable(),
    customer_id: model.text(),
    rating: model.number(),
    title: model.text().nullable(),
    body: model.text(),
    language: model.text(),
    author_name: model.text(),
    verified_purchase: model.boolean().default(true),
    status: model.enum([...REVIEW_STATUSES]).default("pending"),
    featured: model.boolean().default(false),
  })
  .checks([
    {
      name: "review_rating_range",
      expression: (columns) => `${columns.rating} >= 1 AND ${columns.rating} <= 5`,
    },
  ])
  .indexes([
    {
      on: ["product_id", "customer_id"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      on: ["product_id", "status"],
      where: "deleted_at IS NULL",
    },
  ]);

export default Review;
