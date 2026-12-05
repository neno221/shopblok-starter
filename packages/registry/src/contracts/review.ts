import { z } from "zod";
import { Href, Id, IsoDateTime } from "./content";
import { Image } from "./image";

/** Moderation state of a review (M8 D158). */
export const ReviewStatus = z.enum(["pending", "approved", "rejected"]);

/** One review (ReviewItem). */
export const Review = z.object({
  id: Id,
  author: z.string().min(1),
  rating: z.int().min(1).max(5),
  title: z.string().min(1).optional(),
  body: z.string().min(1),
  createdAt: IsoDateTime,
  verified: z.boolean().describe("Bought by the reviewer (the verified mark)"),
  language: z.string().min(2).max(16).optional(),
});

/** A signed-in reviewer's own review, including moderation status (M8 D158, T124). */
export const OwnReview = Review.extend({
  status: ReviewStatus,
});

/** Draft values held for a review form (M8 T124). */
export const ReviewDraft = z.object({
  rating: z.int().min(1).max(5).optional(),
  title: z.string().max(120).optional(),
  body: z.string().max(4000).optional(),
});

/** D160: where "How we check reviews" links (from `site-settings.reviewsPolicy`). */
export const ReviewsPolicy = z.object({
  href: Href,
  external: z.boolean().optional(),
});

/** The review form's content model (ReviewForm, M8 T124). */
export const ReviewForm = z.object({
  productId: Id,
  values: ReviewDraft.optional(),
  policy: ReviewsPolicy.optional(),
});

/** Product stub shown on the write-review page (M8 T124). */
export const WriteReviewProduct = z.object({
  id: Id,
  title: z.string().min(1),
  handle: z.string().min(1),
  href: Href,
  image: Image.optional(),
});

/** The five screens on the write-review page in D162 priority order (M8 T124). */
export const WriteReviewScreen = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("signed-out"), loginHref: Href }),
  z.object({ kind: z.literal("own-review"), review: OwnReview }),
  z.object({ kind: z.literal("not-bought"), ordersHref: Href, lookupHref: Href }),
  z.object({
    kind: z.literal("form"),
    values: ReviewDraft.optional(),
    policy: ReviewsPolicy.optional(),
  }),
  z.object({ kind: z.literal("thanks") }),
]);

/** The write-review page template contract (M8 T124). */
export const WriteReviewPage = z.object({
  product: WriteReviewProduct,
  screen: WriteReviewScreen,
});

/** The average and count a product card shows. */
export const RatingOverview = z.object({
  average: z.number().min(0).max(5),
  count: z.int().nonnegative(),
});

/** A product's ratings (RatingSummary): the average, the count and how many gave each star. */
export const RatingSummary = RatingOverview.extend({
  distribution: z
    .array(z.object({ stars: z.int().min(1).max(5), count: z.int().nonnegative() }))
    .length(5)
    .describe("One row per star, 5 to 1"),
}).superRefine((summary, context) => {
  const stars = summary.distribution.map((row) => row.stars);
  if ([5, 4, 3, 2, 1].some((star, index) => stars[index] !== star))
    context.addIssue({
      code: "custom",
      message: "the rows are 5, 4, 3, 2, 1 stars, in that order",
    });
  const total = summary.distribution.reduce((sum, row) => sum + row.count, 0);
  if (total !== summary.count)
    context.addIssue({
      code: "custom",
      message: `the rows add up to ${total}, not ${summary.count}`,
    });
});

export type ReviewStatus = z.infer<typeof ReviewStatus>;
export type Review = z.infer<typeof Review>;
export type OwnReview = z.infer<typeof OwnReview>;
export type ReviewDraft = z.infer<typeof ReviewDraft>;
export type ReviewsPolicy = z.infer<typeof ReviewsPolicy>;
export type ReviewForm = z.infer<typeof ReviewForm>;
export type WriteReviewProduct = z.infer<typeof WriteReviewProduct>;
export type WriteReviewScreen = z.infer<typeof WriteReviewScreen>;
export type WriteReviewPage = z.infer<typeof WriteReviewPage>;
export type RatingOverview = z.infer<typeof RatingOverview>;
export type RatingSummary = z.infer<typeof RatingSummary>;
