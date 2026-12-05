import type {
  OwnReview,
  ProductCard,
  RatingOverview,
  RatingSummary,
  Review,
  ReviewsPolicy,
  ReviewsSection,
} from "@shopblok/registry/contracts";
import type { OwnReviewDto, ProductReviewsDto, PublicReviewDto } from "../medusa/reviews";

/** Default page size matching `GET /store/products/:id/reviews` (`REVIEWS_PAGE_SIZE`). */
const DEFAULT_REVIEWS_PAGE_SIZE = 6;

/** Empty rating summary (5 down to 1 stars, all zero). */
export const NO_RATINGS: RatingSummary = {
  average: 0,
  count: 0,
  distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0 })),
};

/** Maps a backend public review DTO into the registry's `Review` contract. */
export function toReview(dto: PublicReviewDto): Review {
  const title = dto.title?.trim();
  const language = dto.language?.trim();
  return {
    id: dto.id,
    author: dto.author_name,
    rating: dto.rating,
    ...(title ? { title } : {}),
    body: dto.body,
    createdAt: dto.created_at,
    verified: dto.verified_purchase,
    ...(language ? { language } : {}),
  };
}

/** Maps a customer's own review DTO (including moderation `status`) into `OwnReview`. */
export function toOwnReview(dto: OwnReviewDto): OwnReview {
  return {
    ...toReview(dto),
    status: dto.status,
  };
}

export type ToReviewsSectionOptions = {
  writeHref?: string;
  policy?: ReviewsPolicy;
  pageSize?: number;
};

/** Maps a backend product reviews response into the registry's `ReviewsSection` contract. */
export function toReviewsSection(
  data: ProductReviewsDto,
  page: number,
  options: ToReviewsSectionOptions = {},
): ReviewsSection {
  const pageSize = options.pageSize ?? DEFAULT_REVIEWS_PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(data.summary.count / pageSize));
  return {
    summary: data.summary,
    reviews: data.reviews.map(toReview),
    page: { page, pageCount },
    ...(options.writeHref === undefined ? {} : { writeHref: options.writeHref }),
    ...(options.policy === undefined ? {} : { policy: options.policy }),
  };
}

/** Attaches batched rating overviews (when `count > 0`) to server-built product cards (D159). */
export function withCardRatings(
  cards: readonly ProductCard[],
  ratings: Readonly<Record<string, RatingOverview>>,
): ProductCard[] {
  return cards.map((card) => {
    const overview = ratings[card.id];
    if (overview === undefined || overview.count <= 0) return card;
    return {
      ...card,
      rating: { average: overview.average, count: overview.count },
    };
  });
}
