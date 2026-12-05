import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { moderateReviewsWorkflow } from "../../../../workflows/reviews";
import type { AdminModerateReviewType } from "../validators";

/**
 * `POST /admin/reviews/:id` (D158): approves, rejects, or toggles `featured` on one review,
 * emitting `shopblok.review.changed` only when storefront-visible state changes.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<AdminModerateReviewType>,
  res: MedusaResponse,
) {
  const id = req.params.id ?? "";
  const { status, featured } = req.validatedBody;

  const { result } = await moderateReviewsWorkflow(req.scope).run({
    input: {
      ids: [id],
      ...(status !== undefined ? { status } : {}),
      ...(featured !== undefined ? { featured } : {}),
    },
  });

  res.json({ review: result[0] });
}
