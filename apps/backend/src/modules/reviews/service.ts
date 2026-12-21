import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import type { Context } from "@medusajs/framework/types";
import { InjectManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";

import {
  MAX_FEATURED_REVIEWS,
  buildRatingSummary,
  roundRatingAverage,
  toPublicReview,
  type PublicReview,
  type RatingOverview,
  type RatingSummary,
} from "../../lib/reviews";
import Review from "./models/review";

export type FeaturedReviewsFilter = {
  product_ids?: string[];
  min_rating?: number;
  language?: string;
  limit?: number;
};

/**
 * Custom Medusa module for customer product reviews (D157, D158, D159).
 *
 * Aggregate reads (`summary`, `ratings`) and storefront featured queries run directly in SQL over
 * approved, non-deleted rows so listings and PDPs never pull full review rows for counts.
 */
class ReviewsModuleService extends MedusaService({
  Review,
}) {
  @InjectManager()
  async summary(
    productId: string,
    @MedusaContext() sharedContext: Context<EntityManager> = {},
  ): Promise<RatingSummary> {
    const knex = sharedContext.manager!.getKnex();
    const rows = (await knex("review")
      .select("rating")
      .count("* as count")
      .where("product_id", productId)
      .andWhere("status", "approved")
      .whereNull("deleted_at")
      .groupBy("rating")) as { rating: number | string; count: number | string }[];

    const counts = new Map<number, number>();
    for (const row of rows) {
      const star = Number(row.rating);
      const count = Number(row.count);
      if (star >= 1 && star <= 5 && count > 0) {
        counts.set(star, count);
      }
    }
    return buildRatingSummary(counts);
  }

  @InjectManager()
  async ratings(
    productIds: readonly string[],
    @MedusaContext() sharedContext: Context<EntityManager> = {},
  ): Promise<Record<string, RatingOverview>> {
    const unique = [...new Set(productIds.filter((id) => id !== ""))];
    if (unique.length === 0) return {};

    const knex = sharedContext.manager!.getKnex();
    const rows = (await knex("review")
      .select("product_id")
      .count("* as count")
      .sum("rating as sum")
      .whereIn("product_id", unique)
      .andWhere("status", "approved")
      .whereNull("deleted_at")
      .groupBy("product_id")) as {
      product_id: string;
      count: number | string;
      sum: number | string;
    }[];

    const ratings: Record<string, RatingOverview> = {};
    for (const row of rows) {
      const count = Number(row.count);
      if (count > 0) {
        ratings[row.product_id] = {
          average: roundRatingAverage(Number(row.sum), count),
          count,
        };
      }
    }
    return ratings;
  }

  @InjectManager()
  async featured(
    filters: FeaturedReviewsFilter = {},
    @MedusaContext() sharedContext: Context<EntityManager> = {},
  ): Promise<PublicReview[]> {
    if (filters.product_ids !== undefined && filters.product_ids.length === 0) {
      return [];
    }

    const limit = Math.min(
      Math.max(filters.limit ?? MAX_FEATURED_REVIEWS, 1),
      MAX_FEATURED_REVIEWS,
    );
    const knex = sharedContext.manager!.getKnex();
    let query = knex("review")
      .select(
        "id",
        "product_id",
        "rating",
        "title",
        "body",
        "language",
        "author_name",
        "verified_purchase",
        "created_at",
      )
      .where("status", "approved")
      .andWhere("featured", true)
      .whereNull("deleted_at");

    if (filters.product_ids !== undefined) {
      query = query.whereIn("product_id", filters.product_ids);
    }
    if (filters.min_rating !== undefined) {
      query = query.andWhere("rating", ">=", filters.min_rating);
    }
    if (filters.language !== undefined) {
      query = query.andWhere("language", filters.language);
    }

    // `id` breaks ties between equal timestamps, so the order is the same on every read.
    const rows = (await query
      .orderBy([
        { column: "created_at", order: "desc" },
        { column: "id", order: "desc" },
      ])
      .limit(limit)) as Parameters<typeof toPublicReview>[0][];
    return rows.map(toPublicReview);
  }
}

export default ReviewsModuleService;
