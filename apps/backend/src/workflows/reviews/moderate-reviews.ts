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

import { REVIEW_CHANGED_EVENT, shouldEmitReviewChanged } from "../../lib/reviews";
import { REVIEWS_MODULE, type ReviewsModuleService } from "../../modules/reviews";
import type { ReviewStatus } from "../../modules/reviews/models/review";

export type ModerateReviewsWorkflowInput = {
  ids: string[];
  status?: ReviewStatus;
  featured?: boolean;
};

type Snapshot = {
  id: string;
  product_id: string;
  status: ReviewStatus;
  featured: boolean;
};

const moderateReviewsStep = createStep(
  "moderate-reviews",
  async (input: ModerateReviewsWorkflowInput, { container }) => {
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    const uniqueIds = [...new Set(input.ids)];
    const existing = await reviewsService.listReviews(
      { id: uniqueIds },
      { take: uniqueIds.length },
    );
    const byId = new Map(existing.map((review) => [review.id, review]));
    const missing = uniqueIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Review with id: ${missing[0]} was not found`,
      );
    }

    const snapshots: Snapshot[] = existing.map((review) => ({
      id: review.id,
      product_id: review.product_id,
      status: review.status as ReviewStatus,
      featured: Boolean(review.featured),
    }));

    const planned = snapshots.map((snap) => {
      const nextStatus = input.status ?? snap.status;
      if (input.featured === true && nextStatus !== "approved") {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Only approved reviews can be featured.",
        );
      }
      const nextFeatured =
        input.featured !== undefined
          ? input.featured
          : nextStatus !== "approved"
            ? false
            : snap.featured;

      return { snap, nextStatus, nextFeatured };
    });

    const updates = planned.map(({ snap, nextStatus, nextFeatured }) => ({
      id: snap.id,
      ...(input.status !== undefined ? { status: nextStatus } : {}),
      ...(nextFeatured !== snap.featured || input.featured !== undefined
        ? { featured: nextFeatured }
        : {}),
    }));

    const updated = await reviewsService.updateReviews(updates);
    const changedProductIds = [
      ...new Set(
        planned
          .filter(({ snap, nextStatus, nextFeatured }) =>
            shouldEmitReviewChanged(
              { status: snap.status, featured: snap.featured },
              { status: nextStatus, featured: nextFeatured },
            ),
          )
          .map(({ snap }) => snap.product_id),
      ),
    ];

    return new StepResponse({ reviews: updated, changedProductIds }, snapshots);
  },
  async (snapshots, { container }) => {
    if (!snapshots || snapshots.length === 0) return;
    const reviewsService = container.resolve<ReviewsModuleService>(REVIEWS_MODULE);
    await reviewsService.updateReviews(
      snapshots.map((snap) => ({
        id: snap.id,
        status: snap.status,
        featured: snap.featured,
      })),
    );
  },
);

export const moderateReviewsWorkflow = createWorkflow(
  "moderate-reviews",
  (input: ModerateReviewsWorkflowInput) => {
    const result = moderateReviewsStep(input);

    when("review-moderation-changed-storefront", result, ({ changedProductIds }) => {
      return changedProductIds.length > 0;
    }).then(() => {
      const eventData = transform({ result }, ({ result: { changedProductIds } }) => ({
        product_id: changedProductIds.length === 1 ? changedProductIds[0] : changedProductIds,
      }));
      emitEventStep({
        eventName: REVIEW_CHANGED_EVENT,
        data: eventData,
      });
    });

    const reviews = transform({ result }, ({ result: r }) => r.reviews);
    return new WorkflowResponse(reviews);
  },
);
