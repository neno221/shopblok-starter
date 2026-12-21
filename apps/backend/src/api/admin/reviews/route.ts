import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import { REVIEWS_MODULE, type ReviewsModuleService } from "../../../modules/reviews";
import type { AdminListReviewsType } from "./validators";

/**
 * `GET /admin/reviews` (D158): paginated, filterable review list for Medusa Admin
 * (supports `status`, `rating`, `product_id`, `language`, `featured` and links `product`).
 * Includes `summary` when scoped to a single `product_id`.
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListReviewsType>,
  res: MedusaResponse,
) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const pagination = req.queryConfig?.pagination ?? { skip: 0, take: 20 };
  const productId = req.validatedQuery?.product_id;

  const [{ data: reviews, metadata }, summary] = await Promise.all([
    query.graph({
      entity: "review",
      fields: req.queryConfig.fields,
      filters: req.filterableFields,
      pagination: {
        skip: pagination.skip ?? 0,
        take: pagination.take ?? 20,
        // `id` breaks ties, so no review repeats or is skipped from one page to the next.
        order: {
          ...(pagination.order ?? { created_at: "DESC" }),
          id: pagination.order?.id ?? "DESC",
        },
      },
    }),
    productId
      ? req.scope.resolve<ReviewsModuleService>(REVIEWS_MODULE).summary(productId)
      : Promise.resolve(undefined),
  ]);

  res.json({
    reviews,
    count: metadata?.count ?? reviews.length,
    offset: metadata?.skip ?? pagination.skip ?? 0,
    limit: metadata?.take ?? pagination.take ?? 20,
    ...(summary !== undefined ? { summary } : {}),
  });
}
