// Ours (T38, M8 T122; SETUP.md "Product-page organisms (T38)", D160, D162). Shared parts of the
// `reviews-section` family: props, page range helper, empty state, write link, D160 policy notice,
// showing count, and pagination wrapper.
import { formatMessage } from "@shopblok/i18n/format";
import type { Messages } from "@shopblok/i18n";
import type {
  ReviewsPolicy,
  ReviewsSection as ReviewsSectionContent,
} from "@shopblok/registry/contracts";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Link } from "@shopblok/ui/atoms/link";
import { cn } from "@shopblok/ui/lib/utils";
import { Pagination } from "@shopblok/ui/molecules/pagination";
import NextLink from "next/link";
import type * as React from "react";

type ReviewsSectionProps = ReviewsSectionContent & {
  copy: {
    reviewsSection: Messages["organisms"]["reviewsSection"];
    ratingSummary: Messages["molecules"]["ratingSummary"];
    reviewItem: Messages["molecules"]["reviewItem"];
    pagination: Messages["molecules"]["pagination"];
    rating: Messages["atoms"]["rating"];
    link?: Messages["atoms"]["link"];
  };
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** The address of a page of reviews (`hrefFor(1)` is the first), as Pagination takes it. */
  hrefFor: (page: number) => string;
  /** The section's id: the buy box's rating links to it ("reviews"). Unique on the page. */
  id?: string;
  /** The heading's level (2 by default; the design system's states sit under an h3 and use 4). */
  headingLevel?: 2 | 3 | 4;
  /** next/link's `prefetch` for every link; the design system passes `false`. */
  prefetch?: boolean | null;
  className?: string;
};

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

/** The range of reviews a page shows, 1-based and inclusive: "7 to 12". */
function rangeOf(page: number, pageCount: number, total: number, onPage: number) {
  if (page >= pageCount) return { from: Math.max(total - onPage + 1, 1), to: total };
  return { from: (page - 1) * onPage + 1, to: page * onPage };
}

function ReviewsWriteLink({
  writeHref,
  label,
  prefetch,
  className,
}: {
  writeHref: string | undefined;
  label: string;
  prefetch?: boolean | null;
  className?: string;
}) {
  if (writeHref === undefined) return null;
  return (
    <NextLink
      href={writeHref as LinkHref}
      prefetch={prefetch}
      data-slot="reviews-section-write"
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        "relative w-fit max-w-full wrap-anywhere",
        className,
      )}
    >
      {label}
    </NextLink>
  );
}

/** D160: verified-purchase & pre-publication moderation disclosure with link to the policy page. */
function ReviewsPolicyNotice({
  policy,
  words,
  newTabLabel,
  prefetch,
}: {
  policy: ReviewsPolicy | undefined;
  words: Messages["organisms"]["reviewsSection"];
  newTabLabel?: string;
  prefetch?: boolean | null;
}) {
  if (policy === undefined) return null;
  return (
    <p
      data-slot="reviews-section-policy"
      className="max-w-prose text-xs leading-relaxed text-muted-foreground wrap-anywhere"
    >
      {words.policyNotice}{" "}
      <Link
        href={policy.href as LinkHref}
        prefetch={prefetch}
        target={policy.external ? "_blank" : undefined}
        newTabLabel={policy.external ? newTabLabel : undefined}
      >
        {words.policyLink}
      </Link>
    </p>
  );
}

function ReviewsEmpty({
  words,
  write,
}: {
  words: Messages["organisms"]["reviewsSection"];
  write: React.ReactNode;
}) {
  return (
    <div data-slot="reviews-section-empty" className="flex max-w-prose flex-col gap-3">
      <p className="text-sm font-medium wrap-anywhere">{words.empty}</p>
      <p className="text-sm leading-relaxed wrap-anywhere text-muted-foreground">
        {words.emptyHint}
      </p>
      {write}
    </div>
  );
}

function ReviewsShowingAndPager({
  page,
  total,
  onPage,
  words,
  paginationCopy,
  locale,
  hrefFor,
}: {
  page: { page: number; pageCount: number };
  total: number;
  onPage: number;
  words: Messages["organisms"]["reviewsSection"];
  paginationCopy: Messages["molecules"]["pagination"];
  locale: string;
  hrefFor: (page: number) => string;
}) {
  const range = rangeOf(page.page, page.pageCount, total, onPage);
  return (
    <>
      {onPage === 0 ? null : (
        <p
          data-slot="reviews-section-showing"
          className="text-xs text-muted-foreground tabular-nums"
        >
          {formatMessage(words.showing, { count: total, from: range.from, to: range.to }, locale)}
        </p>
      )}
      <Pagination
        page={page.page}
        pageCount={page.pageCount}
        hrefFor={hrefFor}
        copy={paginationCopy}
        locale={locale}
      />
    </>
  );
}

export { ReviewsEmpty, ReviewsPolicyNotice, ReviewsShowingAndPager, ReviewsWriteLink, rangeOf };
export type { ReviewsSectionProps };
