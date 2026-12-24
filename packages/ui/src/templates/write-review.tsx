// Ours (M8 T124, D158, D162): the `/products/[handle]/review` page template. Renders the
// product header and one of five screens in D162 priority order: signed-out, own-review (with
// moderation badge and plain delete `<form>`), not-bought (with orders and guest-order lookup
// links), form (ReviewForm), or thanks. Server component.
import type { Messages } from "@shopblok/i18n";
import type { WriteReviewPage } from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { Link } from "@shopblok/ui/atoms/link";
import { cn } from "@shopblok/ui/lib/utils";
import { ReviewItem } from "@shopblok/ui/molecules/review-item";
import {
  ReviewForm,
  formatReviewFormError,
  reviewFormCopy,
  type ReviewFormCopy,
  type ReviewFormErrors,
} from "@shopblok/ui/organisms/review-form";
import { ImageOffIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import { FormAlert, FormStatus } from "./form-parts";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];
type FormAction = React.ComponentProps<"form">["action"];

type WriteReviewCopy = {
  page: Messages["templates"]["writeReview"];
  reviewForm: ReviewFormCopy;
  reviewItem: Messages["molecules"]["reviewItem"];
};

function writeReviewCopy(messages: Messages): WriteReviewCopy {
  return {
    page: messages.templates.writeReview,
    reviewForm: reviewFormCopy(messages),
    reviewItem: messages.molecules.reviewItem,
  };
}

type WriteReviewTemplateProps = WriteReviewPage & {
  copy: WriteReviewCopy;
  /** A BCP 47 tag such as `el-CY`. */
  locale: string;
  /** Form submit action (review creation). */
  action?: FormAction;
  /** Own review delete action. */
  deleteAction?: FormAction;
  /** Flash errors and values from a failed submit or delete. */
  errors?: ReviewFormErrors;
  /** Show a polite confirmation banner after deleting an existing review. */
  deleted?: boolean;
  /** Optional Turnstile challenge slot (M7 D143). */
  challenge?: React.ReactNode;
  /** `next/link` prefetch flag (`false` in DS). */
  prefetch?: boolean | null;
  /** Skip-link target id (`main` unless given). */
  mainId?: string;
  /** `div` when rendered inside the DS frame's `<main>`. */
  as?: "main" | "div";
  /** Unique prefix for form field ids when multiple states render on one DS page. */
  fieldIdPrefix?: string;
  className?: string;
};

const STATUS_BADGE = {
  pending: "outline",
  approved: "secondary",
  rejected: "destructive",
} as const;

function WriteReviewTemplate({
  product,
  screen,
  copy,
  locale,
  action,
  deleteAction,
  errors,
  deleted = false,
  challenge,
  prefetch,
  mainId = "main",
  as: Root = "main",
  fieldIdPrefix,
  className,
}: WriteReviewTemplateProps) {
  const words = copy.page;
  const ownReviewError = formatReviewFormError(errors, copy.reviewForm, locale);

  return (
    <Root
      id={mainId}
      data-slot="write-review-template"
      data-screen={screen.kind}
      className={cn(
        "mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-6 px-4 py-8 md:px-6 md:py-12",
        className,
      )}
    >
      <NextLink
        href={product.href as LinkHref}
        prefetch={prefetch}
        data-slot="write-review-back"
        className="inline-flex min-h-11 w-fit max-w-full items-center text-sm font-medium text-foreground underline underline-offset-4 outline-none hover:no-underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {words.backToProduct}
      </NextLink>

      <header className="flex min-w-0 items-center gap-4 border-b border-border pb-5">
        <div className="w-16 shrink-0">
          {product.image === undefined ? (
            <div
              aria-hidden="true"
              className="flex aspect-[4/5] w-full items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-foreground/10"
            >
              <ImageOffIcon className="size-5" />
            </div>
          ) : (
            <Image
              src={product.image.src}
              alt=""
              sizes="64px"
              ratio="portrait"
              radius="lg"
              className="ring-1 ring-foreground/10"
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere md:text-3xl">
            {words.title}
          </h1>
          <p
            data-slot="write-review-product"
            className="text-base text-muted-foreground wrap-anywhere"
          >
            {product.title}
          </p>
        </div>
      </header>

      {deleted ? <FormStatus slot="write-review-deleted">{words.deleted}</FormStatus> : null}

      {screen.kind === "signed-out" ? (
        <section data-slot="write-review-signed-out" className="flex min-w-0 flex-col gap-4">
          <p className="max-w-prose text-base text-muted-foreground wrap-anywhere">
            {words.signedOut.lead}
          </p>
          <NextLink
            href={screen.loginHref as LinkHref}
            prefetch={prefetch}
            data-slot="write-review-login"
            className={cn(buttonVariants({ size: "lg" }), "w-fit max-w-full")}
          >
            {words.signedOut.login}
          </NextLink>
        </section>
      ) : screen.kind === "own-review" ? (
        <section
          data-slot="write-review-own"
          className="flex min-w-0 flex-col gap-5 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
        >
          {ownReviewError === undefined ? null : (
            <FormAlert slot="write-review-error">{ownReviewError}</FormAlert>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg leading-snug font-semibold tracking-tight wrap-anywhere">
              {words.ownReview.title}
            </h2>
            <Badge
              data-slot="write-review-status"
              data-status={screen.review.status}
              variant={STATUS_BADGE[screen.review.status]}
            >
              {words.ownReview.statuses[screen.review.status]}
            </Badge>
          </div>
          <ReviewItem
            review={screen.review}
            copy={copy.reviewItem}
            locale={locale}
            headingLevel={3}
          />
          <form
            action={deleteAction}
            method={typeof deleteAction === "function" ? undefined : "post"}
            data-slot="write-review-delete-form"
            className="border-t border-border pt-4"
          >
            <input type="hidden" name="reviewId" value={screen.review.id} />
            <Button
              type="submit"
              variant="destructive"
              size="lg"
              data-slot="write-review-delete"
              className="w-fit max-w-full"
            >
              {words.ownReview.delete}
            </Button>
          </form>
        </section>
      ) : screen.kind === "not-bought" ? (
        <section data-slot="write-review-not-bought" className="flex min-w-0 flex-col gap-4">
          <p className="max-w-prose text-base text-foreground wrap-anywhere">
            {words.notBought.message}
          </p>
          <NextLink
            href={screen.ordersHref as LinkHref}
            prefetch={prefetch}
            data-slot="write-review-orders"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-fit max-w-full")}
          >
            {words.notBought.orders}
          </NextLink>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {words.notBought.guestLead}{" "}
            <Link
              href={screen.lookupHref as LinkHref}
              prefetch={prefetch}
              data-slot="write-review-lookup"
            >
              {words.notBought.lookup}
            </Link>
          </p>
        </section>
      ) : screen.kind === "thanks" ? (
        <section data-slot="write-review-thanks-section" className="flex min-w-0 flex-col gap-5">
          <FormStatus slot="write-review-thanks">{words.thanks.message}</FormStatus>
          <NextLink
            href={product.href as LinkHref}
            prefetch={prefetch}
            data-slot="write-review-done-back"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-fit max-w-full")}
          >
            {words.thanks.backToProduct}
          </NextLink>
        </section>
      ) : (
        <ReviewForm
          productId={product.id}
          values={screen.values}
          policy={screen.policy}
          copy={copy.reviewForm}
          locale={locale}
          action={action}
          errors={errors}
          challenge={challenge}
          prefetch={prefetch}
          fieldIdPrefix={fieldIdPrefix}
        />
      )}
    </Root>
  );
}

export { WriteReviewTemplate, writeReviewCopy };
export type { WriteReviewCopy, WriteReviewTemplateProps };
