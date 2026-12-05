import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import { emitEventStep } from "@medusajs/medusa/core-flows";

import { REVIEW_CHANGED_EVENT } from "../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../modules/reviews";

export type DeleteReviewsByScopeInput = {
  customer_ids?: string[];
  product_ids?: string[];
};

const softDeleteReviewsByScopeStep = createStep(
  "soft-delete-reviews-by-scope",
  async (input: DeleteReviewsByScopeInput, { container }) => {
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    const customerIds = [...new Set((input.customer_ids ?? []).filter(Boolean))];
    const productIds = [...new Set((input.product_ids ?? []).filter(Boolean))];

    if (customerIds.length === 0 && productIds.length === 0) {
      return new StepResponse(
        { deletedIds: [] as string[], affectedProductIds: [] as string[] },
        [],
      );
    }

    const filters: Record<string, string[]> = {};
    if (customerIds.length > 0) filters.customer_id = customerIds;
    if (productIds.length > 0) filters.product_id = productIds;

    const rows = await reviewsService.listReviews(filters, {
      take: null,
      select: ["id", "product_id", "status"],
    });
    if (rows.length === 0) {
      return new StepResponse(
        { deletedIds: [] as string[], affectedProductIds: [] as string[] },
        [],
      );
    }

    const deletedIds = rows.map((row) => row.id);
    await reviewsService.softDeleteReviews(deletedIds);

    const affectedProductIds = [
      ...new Set(rows.filter((row) => row.status === "approved").map((row) => row.product_id)),
    ];

    return new StepResponse({ deletedIds, affectedProductIds }, deletedIds);
  },
  async (deletedIds, { container }) => {
    if (!deletedIds || deletedIds.length === 0) return;
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    await reviewsService.restoreReviews(deletedIds);
  },
);

export const deleteReviewsByScopeWorkflow = createWorkflow(
  "delete-reviews-by-scope",
  (input: DeleteReviewsByScopeInput) => {
    const result = softDeleteReviewsByScopeStep(input);

    when("deleted-scope-reviews-affect-storefront", result, ({ affectedProductIds }) => {
      return affectedProductIds.length > 0;
    }).then(() => {
      const eventData = transform({ result }, ({ result: { affectedProductIds } }) => ({
        product_id: affectedProductIds.length === 1 ? affectedProductIds[0] : affectedProductIds,
      }));
      emitEventStep({
        eventName: REVIEW_CHANGED_EVENT,
        data: eventData,
      });
    });

    const deletedIds = transform({ result }, ({ result: r }) => r.deletedIds);
    return new WorkflowResponse({ deleted_ids: deletedIds });
  },
);
