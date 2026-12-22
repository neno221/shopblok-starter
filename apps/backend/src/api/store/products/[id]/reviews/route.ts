import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";

import { REVIEW_PAGE_SIZE, toPublicReview, type PublicReview } from "../../../../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../../../../modules/reviews";
import { storeProductReviewsQueryConfig } from "../../../reviews/validators";

type WithPublishableKey = {
  publishable_key_context?: { sales_channel_ids?: string[] };
};

/**
 * `GET /store/products/:id/reviews` (D159): approved reviews for one product, newest first,
 * 6 per page by default, alongside the product's SQL rating summary. Never returns `customer_id`
 * or `email` (enforced by both `req.queryConfig` and `toPublicReview`).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const productId = req.params.id ?? "";
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);

  const { data: products } = (await query.graph({
    entity: "product",
    fields: ["id", "status", "sales_channels.id"],
    filters: { id: productId },
    pagination: { skip: 0, take: 1 },
  })) as {
    data: { id: string; status?: string; sales_channels?: ({ id?: string } | null)[] | null }[];
  };

  const product = products[0];
  const channelIds =
    (req as unknown as WithPublishableKey).publishable_key_context?.sales_channel_ids ?? [];
  const inChannel =
    channelIds.length === 0 ||
    (product?.sales_channels ?? []).some(
      (channel) => channel?.id && channelIds.includes(channel.id),
    );

  if (!product || product.status !== "published" || !inChannel) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Product with id: ${productId} was not found`,
    );
  }

  const pagination = req.queryConfig?.pagination ?? { skip: 0, take: REVIEW_PAGE_SIZE };
  const skip = pagination.skip ?? 0;
  const take = pagination.take ?? REVIEW_PAGE_SIZE;

  const reviewsService = req.scope.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const [{ data: rows, metadata }, summary] = await Promise.all([
    query.graph({
      entity: "review",
      fields: storeProductReviewsQueryConfig.defaults,
      filters: { product_id: productId, status: "approved" },
      pagination: {
        skip,
        take,
        // `id` breaks ties, so no review repeats or is skipped from one page to the next.
        order: { created_at: "DESC", id: "DESC" },
      },
    }),
    reviewsService.summary(productId),
  ]);

  const reviews: PublicReview[] = rows.map((row) =>
    toPublicReview(row as unknown as Parameters<typeof toPublicReview>[0]),
  );

  res.json({
    reviews,
    summary,
    count: metadata?.count ?? summary.count,
    offset: skip,
    limit: take,
  });
}
