import { MedusaError } from "@medusajs/framework/utils";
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

export type DeleteOwnReviewWorkflowInput = {
  id: string;
  customer_id: string;
};

const softDeleteOwnReviewStep = createStep(
  "soft-delete-own-review",
  async (input: DeleteOwnReviewWorkflowInput, { container }) => {
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    const existing = await reviewsService.listReviews(
      { id: input.id, customer_id: input.customer_id },
      { take: 1, select: ["id", "product_id", "status"] },
    );
    const review = existing[0];
    if (!review) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Review with id: ${input.id} was not found`,
      );
    }

    await reviewsService.softDeleteReviews([review.id]);
    return new StepResponse(
      {
        id: review.id,
        product_id: review.product_id,
        wasApproved: review.status === "approved",
      },
      review.id,
    );
  },
  async (deletedId, { container }) => {
    if (!deletedId) return;
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    await reviewsService.restoreReviews([deletedId]);
  },
);

export const deleteOwnReviewWorkflow = createWorkflow(
  "delete-own-review",
  (input: DeleteOwnReviewWorkflowInput) => {
    const deleted = softDeleteOwnReviewStep(input);

    when("deleted-own-review-was-approved", deleted, (d) => d.wasApproved).then(() => {
      const eventData = transform({ deleted }, ({ deleted: d }) => ({
        product_id: d.product_id,
      }));
      emitEventStep({
        eventName: REVIEW_CHANGED_EVENT,
        data: eventData,
      });
    });

    const id = transform({ deleted }, ({ deleted: d }) => d.id);
    return new WorkflowResponse({ id, object: "review" as const, deleted: true as const });
  },
);
