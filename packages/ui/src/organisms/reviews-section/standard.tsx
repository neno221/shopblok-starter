// Ours (T38, SETUP.md "Product-page organisms (T38)"; M8 T122). The `reviews-section` family's
// first member (`standard`): M2's two-column layout (summary + write link on the start from `lg`,
// divided review list beside it) with the shared D160 policy notice when passed.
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

function ReviewsSectionStandard({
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
      data-variant="standard"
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
        <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] lg:gap-10">
          <Card
            data-slot="reviews-section-summary"
            className="min-w-0 gap-5 rounded-xl p-5 ring-1 ring-foreground/10 lg:sticky lg:top-24 lg:self-start"
          >
            <RatingSummary summary={summary} copy={copy.ratingSummary} locale={locale} />
            {write}
          </Card>
          <div data-slot="reviews-section-reviews" className="flex min-w-0 flex-col gap-6">
            {reviews.length === 0 ? null : (
              <ul role="list" aria-label={words.list} className="flex flex-col">
                {reviews.map((review) => (
                  <li
                    key={review.id}
                    className="border-b border-border py-6 first:pt-0 last:border-b-0"
                  >
                    <ReviewItem
                      review={review}
                      copy={copy.reviewItem}
                      locale={locale}
                      headingLevel={reviewHeading}
                    />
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

export { ReviewsSectionStandard };
