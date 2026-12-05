import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";

import {
  hasPurchasedProduct,
  toOwnReview,
  type OrderForPurchaseCheck,
} from "../../../../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../../../../modules/reviews";
import { createReviewWorkflow } from "../../../../../workflows/reviews";
import type { StoreCreateReviewType, StoreGetOwnReviewType } from "../../../reviews/validators";

type WithPublishableKey = {
  publishable_key_context?: { sales_channel_ids?: string[] };
};

/**
 * `GET /store/customers/me/reviews?product_id=...` (D159): returns the signed-in customer's
 * own review for the product (if any, including `status`) and `bought: boolean` so the write
 * page can show the right state without leaking `customer_id` or `email`.
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, StoreGetOwnReviewType>,
  res: MedusaResponse,
) {
  const productId = req.validatedQuery.product_id;
  const customerId = req.auth_context.actor_id;
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);

  const { data: products } = (await query.graph({
    entity: "product",
    fields: ["id", "status", "sales_channels.id", "variants.id"],
    filters: { id: productId },
  })) as {
    data: {
      id: string;
      status?: string;
      sales_channels?: ({ id?: string } | null)[] | null;
      variants?: ({ id?: string } | null)[] | null;
    }[];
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

  const reviewsService = req.scope.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const [existing, { data: orders }] = await Promise.all([
    reviewsService.listReviews({ product_id: productId, customer_id: customerId }, { take: 1 }),
    query.graph({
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
    }) as Promise<{ data: OrderForPurchaseCheck[] }>,
  ]);

  const variantIds = new Set(
    (product.variants ?? []).flatMap((variant) => (variant?.id ? [variant.id] : [])),
  );
  const bought = hasPurchasedProduct(orders, productId, variantIds);

  res.json({
    review: existing[0]
      ? toOwnReview(existing[0] as unknown as Parameters<typeof toOwnReview>[0])
      : null,
    bought,
  });
}

/**
 * `POST /store/customers/me/reviews` (D158, D170): creates a pending, verified-purchase review
 * for the signed-in customer. Returns 403 for non-buyers and 409 for duplicate active reviews.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StoreCreateReviewType>,
  res: MedusaResponse,
) {
  const { product_id, rating, title, body, language } = req.validatedBody;
  const customerId = req.auth_context.actor_id;

  try {
    const { result } = await createReviewWorkflow(req.scope).run({
      input: {
        product_id,
        customer_id: customerId,
        sales_channel_ids: (req as unknown as WithPublishableKey).publishable_key_context
          ?.sales_channel_ids,
        rating,
        title,
        body,
        language,
        request_locale: (req as { locale?: string }).locale,
      },
    });

    res.status(201).json({
      review: toOwnReview(result as unknown as Parameters<typeof toOwnReview>[0]),
    });
  } catch (error) {
    if (
      error instanceof MedusaError &&
      (error.type === MedusaError.Types.CONFLICT ||
        error.type === MedusaError.Types.DUPLICATE_ERROR)
    ) {
      res.status(409).json({
        type: error.type,
        message: error.message,
      });
      return;
    }
    throw error;
  }
}
