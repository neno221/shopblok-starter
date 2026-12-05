import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { moderateReviewsWorkflow } from "../../../../workflows/reviews";
import type { AdminBatchModerateReviewsType } from "../validators";

/**
 * `POST /admin/reviews/batch` (D158): bulk approve/reject/feature reviews in one workflow run.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<AdminBatchModerateReviewsType>,
  res: MedusaResponse,
) {
  const { ids, status, featured } = req.validatedBody;

  const { result } = await moderateReviewsWorkflow(req.scope).run({
    input: {
      ids,
      ...(status !== undefined ? { status } : {}),
      ...(featured !== undefined ? { featured } : {}),
    },
  });

  res.json({ reviews: result });
}
