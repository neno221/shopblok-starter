import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

import type { AdminListReviewsType } from "./validators";

/**
 * `GET /admin/reviews` (D158): paginated, filterable review list for Medusa Admin
 * (supports `status`, `rating`, `product_id`, `language`, `featured` and links `product`).
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, AdminListReviewsType>,
  res: MedusaResponse,
) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const pagination = req.queryConfig?.pagination ?? { skip: 0, take: 20 };

  const { data: reviews, metadata } = await query.graph({
    entity: "review",
    fields: req.queryConfig.fields,
    filters: req.filterableFields,
    pagination: {
      skip: pagination.skip ?? 0,
      take: pagination.take ?? 20,
      order: pagination.order ?? { created_at: "DESC" },
    },
  });

  res.json({
    reviews,
    count: metadata?.count ?? reviews.length,
    offset: metadata?.skip ?? pagination.skip ?? 0,
    limit: metadata?.take ?? pagination.take ?? 20,
  });
}
