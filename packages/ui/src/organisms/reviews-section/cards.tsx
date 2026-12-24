// Ours (M8 T122, D162). The `reviews-section` family's `cards` member: a full-width top summary
// band (average and star bars side by side, write link at its end) above a responsive grid of
// review cards (1 column on phones, 2 from `md`, 3 from `lg`).
import { cn } from "@shopblok/ui/lib/utils";
import { RatingSummary } from "@shopblok/ui/molecules/rating-summary";
import { ReviewItem } from "@shopblok/ui/molecules/review-item";
import { Card } from "@shopblok/ui/primitives/card";
import {
  ReviewsEmpty,
  ReviewsPolicyNotice,
  ReviewsShowingAndPager,
  ReviewsWriteLink,
  type ReviewsSectionProps,
} from "./parts";

function ReviewsSectionCards({
  summary,
  reviews,
  page,
  writeHref,
  policy,
  copy,
  locale,
  hrefFor,
  id = "reviews",
  headingLevel = 2,
  prefetch,
  className,
}: ReviewsSectionProps) {
  const words = copy.reviewsSection;
  const headingId = `${id}-title`;
  const Heading = `h${headingLevel}` as const;
  const reviewHeading = (headingLevel + 1) as 3 | 4 | 5;
  const none = summary.count === 0;

  const write = <ReviewsWriteLink writeHref={writeHref} label={words.write} prefetch={prefetch} />;

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      data-slot="reviews-section"
      data-variant="cards"
      className={cn("flex min-w-0 flex-col gap-6", className)}
    >
      <Heading
        id={headingId}
        data-slot="reviews-section-title"
        className="text-xl leading-snug font-semibold tracking-tight wrap-anywhere"
      >
        {words.title}
      </Heading>
      <ReviewsPolicyNotice
        policy={policy}
        words={words}
        newTabLabel={copy.link?.newTab}
        prefetch={prefetch}
      />
      {none ? (
        <ReviewsEmpty words={words} write={write} />
      ) : (
        <div className="flex min-w-0 flex-col gap-6">
          <Card
            data-slot="reviews-section-summary"
            className="min-w-0 flex-col gap-6 rounded-xl p-5 ring-1 ring-foreground/10 sm:p-6 md:flex-row md:items-center md:justify-between"
          >
            <RatingSummary
              summary={summary}
              copy={copy.ratingSummary}
              locale={locale}
              layout="row"
            />
            {writeHref === undefined ? null : (
              <ReviewsWriteLink
                writeHref={writeHref}
                label={words.write}
                prefetch={prefetch}
                className="md:shrink-0"
              />
            )}
          </Card>
          <div data-slot="reviews-section-reviews" className="flex min-w-0 flex-col gap-6">
            {reviews.length === 0 ? null : (
              <ul
                role="list"
                aria-label={words.list}
                className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
              >
                {reviews.map((review) => (
                  <li key={review.id} className="flex min-w-0">
                    <Card className="w-full min-w-0 gap-0 rounded-xl p-5 ring-1 ring-foreground/10">
                      <ReviewItem
                        review={review}
                        copy={copy.reviewItem}
                        locale={locale}
                        headingLevel={reviewHeading}
                      />
                    </Card>
                  </li>
                ))}
              </ul>
            )}
            <ReviewsShowingAndPager
              page={page}
              total={summary.count}
              onPage={reviews.length}
              words={words}
              paginationCopy={copy.pagination}
              locale={locale}
              hrefFor={hrefFor}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export { ReviewsSectionCards };
