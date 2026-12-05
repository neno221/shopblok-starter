import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { deleteOwnReviewWorkflow } from "../../../../../../workflows/reviews";

/**
 * `DELETE /store/customers/me/reviews/:id` (D158): soft-deletes the signed-in customer's own
 * review (404 if missing or another customer's) and emits `shopblok.review.changed` if approved.
 */
export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const id = req.params.id ?? "";
  const customerId = req.auth_context.actor_id;

  const { result } = await deleteOwnReviewWorkflow(req.scope).run({
    input: { id, customer_id: customerId },
  });

  res.json(result);
}
