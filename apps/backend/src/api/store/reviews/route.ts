import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import {
  MAX_FEATURED_REVIEWS,
  isVisibleProduct,
  listVisiblePublishedProductIds,
  type ProductVisibilityStub,
} from "../../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../../modules/reviews";
import type { StoreListFeaturedReviewsType } from "./validators";

type WithPublishableKey = {
  publishable_key_context?: { sales_channel_ids?: string[] };
};

/**
 * `GET /store/reviews` (D159, D163): approved reviews marked `featured: true` for `testimonials`
 * blocks, newest first, up to 12, optionally filtered by product, category, collection, min rating,
 * and language. Never returns `customer_id` or `email`.
 */
export async function GET(
  req: MedusaRequest<unknown, StoreListFeaturedReviewsType>,
  res: MedusaResponse,
) {
  const { product_id, category_id, collection_id, min_rating, language, limit } =
    req.validatedQuery ?? {};
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const channelIds =
    (req as unknown as WithPublishableKey).publishable_key_context?.sales_channel_ids ?? [];

  let productIds: string[];

  if (category_id !== undefined) {
    const { data: categories } = (await query.graph({
      entity: "product_category",
      fields: [
        "id",
        "products.id",
        "products.status",
        "products.collection_id",
        "products.sales_channels.id",
      ],
      filters: { id: category_id },
      pagination: { skip: 0, take: 1 },
    })) as { data: { id: string; products?: (ProductVisibilityStub | null)[] | null }[] };

    const products = (categories[0]?.products ?? []).filter(
      (product): product is ProductVisibilityStub =>
        isVisibleProduct(product, channelIds) &&
        (product_id === undefined || product?.id === product_id) &&
        (collection_id === undefined || product?.collection_id === collection_id),
    );
    productIds = products.map((product) => product.id);
  } else {
    productIds = await listVisiblePublishedProductIds(query, {
      productId: product_id,
      collectionId: collection_id,
      channelIds,
    });
  }

  const reviewsService = req.scope.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const effectiveLimit = Math.min(limit ?? MAX_FEATURED_REVIEWS, MAX_FEATURED_REVIEWS);

  const reviews = await reviewsService.featured({
    product_ids: productIds,
    min_rating,
    language,
    limit: effectiveLimit,
  });

  res.json({ reviews, count: reviews.length });
}
