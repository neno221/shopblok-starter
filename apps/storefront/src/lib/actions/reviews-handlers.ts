import "server-only";
import type { ReviewFormErrors } from "@shopblok/ui/organisms/review-form";
import { BODY_MAX, BODY_MIN, TITLE_MAX } from "@shopblok/ui/organisms/review-form";
import { updateTag } from "next/cache";
import { z } from "zod";
import { features } from "../cms/features";
import type { Flash } from "../flash";
import { getMarketContext } from "../market-context";
import { createCustomerReview, deleteOwnReview } from "../medusa/reviews";
import { MedusaRequestError } from "../medusa/sdk";
import { requireChallenge, TURNSTILE_FIELD } from "../security/turnstile";
import { action, ActionError } from "./action";
import { contextFor, formText as text, marketKey } from "./inputs";

export const REVIEW_FIELDS = ["rating", "title", "body"] as const;

export const createReviewSchema = z.object({
  market: marketKey,
  productId: z.string().trim().min(1).max(128),
  rating: z.coerce.number().int().min(1).max(5),
  title: text(TITLE_MAX),
  body: z.string().trim().min(BODY_MIN).max(BODY_MAX),
  [TURNSTILE_FIELD]: z.string().max(4096).optional(),
});

export const deleteReviewSchema = z.object({
  market: marketKey,
  handle: z.string().trim().min(1).max(200),
  reviewId: z.string().trim().min(1).max(128),
});

/**
 * Bug audit 2026-12-19, H10: a tab left open or a replayed post must not write once reviews are
 * switched off for the market.
 */
async function assertReviewsEnabled(market: string): Promise<void> {
  const context = await getMarketContext(market);
  const enabled = await features(
    context === null ? undefined : { market: context.market, draft: false },
  );
  if (!enabled.reviews) {
    throw new ActionError("not-found", "reviews off");
  }
}

/**
 * Submits a customer review for a purchased product (D158, D170).
 * Checks Turnstile first (D143), forwards `signedClientHeader` via `medusaRequest`, and maps
 * Medusa 403 (`not-bought`), 409 (`duplicate`), and 429 (`too-many` with `retryAfter`).
 */
export const createReviewAction = action(
  createReviewSchema,
  async ({ market, productId, rating, title, body, [TURNSTILE_FIELD]: token }) => {
    await requireChallenge(token);
    const context = await contextFor(market);
    await assertReviewsEnabled(market);
    try {
      const review = await createCustomerReview({
        productId,
        rating,
        ...(title === undefined ? {} : { title }),
        body,
        language: context.market.language,
      });
      return { id: review.id, status: review.status };
    } catch (error) {
      if (error instanceof MedusaRequestError) {
        if (error.status === 403) throw new ActionError("rejected", "not bought", "not-bought");
        if (error.status === 409)
          throw new ActionError("rejected", "already reviewed", "duplicate");
      }
      throw error;
    }
  },
  { auth: "customer" },
);

/** Soft-deletes the signed-in customer's own review and revalidates cached product and review tags. */
export const deleteReviewAction = action(
  deleteReviewSchema,
  async ({ market, handle, reviewId }) => {
    await contextFor(market);
    await assertReviewsEnabled(market);
    await deleteOwnReview(reviewId);
    updateTag(`product:${handle}`);
    updateTag("reviews");
    return { deleted: true };
  },
  { auth: "customer" },
);

const FORM_ERRORS = new Set([
  "not-bought",
  "duplicate",
  "rejected",
  "unavailable",
  "unauthorized",
  "too-many",
  "challenge",
] as const);

/** Maps flash errors/values from a failed review submit or delete to `ReviewFormErrors`. */
export function reviewErrorsOf(flash: Flash | null): ReviewFormErrors {
  if (flash === null) return {};
  const errors: ReviewFormErrors = {};
  if (flash.form !== undefined) {
    errors.form = (
      FORM_ERRORS.has(flash.form as NonNullable<ReviewFormErrors["form"]>) ? flash.form : "rejected"
    ) as NonNullable<ReviewFormErrors["form"]>;
  }
  if (errors.form === "too-many") errors.retryAfter = flash.retryAfter ?? 60;
  const fields: NonNullable<ReviewFormErrors["fields"]> = {};
  for (const [name, kind] of Object.entries(flash.errors ?? {})) {
    if (name === "rating") fields.rating = "required";
    else if (name === "title") fields.title = kind === "long" ? "long" : "invalid";
    else if (name === "body") {
      fields.body = kind === "required" || kind === "short" || kind === "long" ? kind : "invalid";
    }
  }
  if (Object.keys(fields).length > 0) errors.fields = fields;
  return errors;
}

/** Classifies raw `FormData` field errors before `leaveFlash` truncates long values to 200 chars. */
export function classifyReviewErrors(
  rawErrors: Partial<Record<string, string>>,
  data: FormData,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, kind] of Object.entries(rawErrors)) {
    if (kind === undefined) continue;
    if (name === "rating") {
      out.rating = "required";
    } else if (name === "title") {
      const rawTitle = data.get("title");
      out.title =
        typeof rawTitle === "string" && rawTitle.trim().length > TITLE_MAX ? "long" : kind;
    } else if (name === "body") {
      const rawBody = data.get("body");
      const trimmed = typeof rawBody === "string" ? rawBody.trim() : "";
      if (trimmed.length === 0) out.body = "required";
      else if (trimmed.length < BODY_MIN) out.body = "short";
      else if (trimmed.length > BODY_MAX) out.body = "long";
      else out.body = kind;
    } else {
      out[name] = kind;
    }
  }
  return out;
}
