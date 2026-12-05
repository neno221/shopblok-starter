import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { REVIEWS_MODULE, type ReviewsModuleService } from "../../../../modules/reviews";
import type { StoreGetRatingsType } from "../validators";

/**
 * `GET /store/reviews/ratings?product_id[]=...` (D159): batched average and approved review count
 * for up to 100 products in a single SQL query (for listing/search/collection product cards).
 */
export async function GET(req: MedusaRequest<unknown, StoreGetRatingsType>, res: MedusaResponse) {
  const raw = req.validatedQuery?.product_id;
  const ids = [...new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).filter((id) => id !== ""))];

  if (ids.length === 0) {
    res.json({ ratings: {} });
    return;
  }

  const reviewsService = req.scope.resolve<ReviewsModuleService>(REVIEWS_MODULE);
  const ratings = await reviewsService.ratings(ids);
  res.json({ ratings });
}
