// Ours (M8 T124, D160, D162): plain `<form>` for submitting a product review without
// JavaScript (PRG 303 + flash). Includes `RatingInput`, optional title (<= 120), body
// (20..4000 with upfront limits), D160 Omnibus policy notice, optional Turnstile challenge slot,
// and double-submit guard while pending. Server component.
import { formatMessage, type Messages } from "@shopblok/i18n";
import type { ReviewForm as ReviewFormContent } from "@shopblok/registry/contracts";
import { Button } from "@shopblok/ui/atoms/button";
import { Link } from "@shopblok/ui/atoms/link";
import { RatingInput } from "@shopblok/ui/atoms/rating-input";
import { Textarea } from "@shopblok/ui/atoms/textarea";
import { minutesToWait } from "@shopblok/ui/lib/refusal";
import { cn } from "@shopblok/ui/lib/utils";
import { FormErrorSummary, type FormErrorItem } from "@shopblok/ui/molecules/form-error-summary";
import { FormAlert, TextField } from "@shopblok/ui/templates/form-parts";
import { CircleAlertIcon } from "lucide-react";
import { useId } from "react";
import type * as React from "react";

const TITLE_MAX = 120;
const BODY_MIN = 20;
const BODY_MAX = 4000;

type ReviewFormField = "rating" | "title" | "body";
type ReviewFormFieldError = "required" | "short" | "long" | "invalid";

type ReviewFormErrors = {
  form?: keyof Messages["organisms"]["reviewForm"]["formErrors"];
  fields?: Partial<Record<ReviewFormField, ReviewFormFieldError>>;
  /** With `too-many` (M7 D142, D170): seconds to wait before trying again. */
  retryAfter?: number;
};

type ReviewFormCopy = {
  reviewForm: Messages["organisms"]["reviewForm"];
  ratingInput: Messages["atoms"]["ratingInput"];
  reviewsSection: Pick<Messages["organisms"]["reviewsSection"], "policyNotice" | "policyLink">;
  link?: Pick<Messages["atoms"]["link"], "newTab">;
  errorSummary?: Messages["molecules"]["formErrorSummary"];
};

type LinkHref = React.ComponentProps<typeof Link>["href"];

type ReviewFormProps = Omit<React.ComponentProps<"form">, "children" | "action" | "method"> &
  ReviewFormContent & {
    copy: ReviewFormCopy;
    /** A BCP 47 tag such as `el-CY`. */
    locale: string;
    /** Server action or endpoint URL. */
    action?: React.ComponentProps<"form">["action"];
    errors?: ReviewFormErrors;
    /** Flash token from `?f=` so repeated invalid submits with identical errors still focus the summary. */
    focusKey?: string;
    status?: "idle" | "pending";
    /** Optional Turnstile challenge slot (M7 D143). */
    challenge?: React.ReactNode;
    /** `next/link` prefetch flag (`false` in DS). */
    prefetch?: boolean | null;
    /** Optional base id prefix so multiple DS states on one page have unique field ids. */
    fieldIdPrefix?: string;
  };

function reviewFormCopy(messages: Messages): ReviewFormCopy {
  return {
    reviewForm: messages.organisms.reviewForm,
    ratingInput: messages.atoms.ratingInput,
    reviewsSection: {
      policyNotice: messages.organisms.reviewsSection.policyNotice,
      policyLink: messages.organisms.reviewsSection.policyLink,
    },
    link: { newTab: messages.atoms.link.newTab },
    errorSummary: messages.molecules.formErrorSummary,
  };
}

/** Formats the form-level review error alert, interpolating `{minutes}` for `too-many`. */
function formatReviewFormError(
  errors: ReviewFormErrors | undefined,
  copy: Pick<ReviewFormCopy, "reviewForm">,
  locale: string,
): string | undefined {
  if (errors?.form === undefined) return undefined;
  const formErrors = copy.reviewForm.formErrors;
  if (errors.form === "too-many") {
    return formatMessage(
      formErrors["too-many"],
      { minutes: minutesToWait(errors.retryAfter) },
      locale,
    );
  }
  return formErrors[errors.form];
}

function ReviewForm({
  productId,
  values,
  policy,
  copy,
  locale,
  action,
  errors = {},
  focusKey,
  status = "idle",
  challenge,
  prefetch,
  fieldIdPrefix,
  className,
  ...props
}: ReviewFormProps) {
  const generatedId = useId();
  const baseId = fieldIdPrefix ?? generatedId;
  const words = copy.reviewForm;
  const pending = status === "pending";
  const formError = formatReviewFormError(errors, copy, locale);

  const ratingError = errors.fields?.rating === undefined ? undefined : words.errors.ratingRequired;
  const titleError =
    errors.fields?.title === undefined
      ? undefined
      : errors.fields.title === "long"
        ? formatMessage(words.errors.titleTooLong, { max: TITLE_MAX }, locale)
        : formatMessage(words.errors.invalid, { field: words.titleLabel }, locale);
  const bodyError = (() => {
    const kind = errors.fields?.body;
    if (kind === undefined) return undefined;
    if (kind === "required") return words.errors.bodyRequired;
    if (kind === "short")
      return formatMessage(words.errors.bodyTooShort, { min: BODY_MIN }, locale);
    if (kind === "long") return formatMessage(words.errors.bodyTooLong, { max: BODY_MAX }, locale);
    return formatMessage(words.errors.invalid, { field: words.bodyLabel }, locale);
  })();

  const bodyId = `${baseId}-body`;
  const bodyErrorId = `${bodyId}-error`;
  const bodyHintId = `${bodyId}-hint`;
  const bodyDescribed = [bodyError === undefined ? null : bodyErrorId, bodyHintId]
    .filter((each) => each !== null)
    .join(" ");
  const summaryErrors: FormErrorItem[] = [
    ...(ratingError === undefined ? [] : [{ id: `${baseId}-rating-1`, message: ratingError }]),
    ...(titleError === undefined ? [] : [{ id: `${baseId}-title`, message: titleError }]),
    ...(bodyError === undefined ? [] : [{ id: bodyId, message: bodyError }]),
  ];

  return (
    <form
      data-slot="review-form"
      action={action}
      method={typeof action === "function" ? undefined : "post"}
      aria-busy={pending ? true : undefined}
      className={cn("flex min-w-0 flex-col gap-5", className)}
      {...props}
    >
      {pending ? <button type="submit" disabled hidden tabIndex={-1} aria-hidden="true" /> : null}
      <input type="hidden" name="productId" value={productId} />
      {formError === undefined ? null : <FormAlert slot="review-form-error">{formError}</FormAlert>}
      <FormErrorSummary
        heading={copy.errorSummary?.heading ?? "Please fix the following:"}
        errors={summaryErrors}
        focusKey={focusKey}
        autoFocus="flash"
      />
      <RatingInput
        id={`${baseId}-rating`}
        name={fieldIdPrefix === undefined ? "rating" : `${fieldIdPrefix}-rating`}
        defaultValue={values?.rating}
        required
        disabled={pending}
        legend={words.ratingLabel}
        copy={copy.ratingInput}
        locale={locale}
        error={ratingError}
      />
      <TextField
        id={`${baseId}-title`}
        name="title"
        label={words.titleLabel}
        optionalLabel={words.optional}
        maxLength={TITLE_MAX}
        defaultValue={values?.title ?? ""}
        disabled={pending}
        data-truncate=""
        hint={formatMessage(words.titleHint, { max: TITLE_MAX }, locale)}
        error={titleError}
      />
      <div data-slot="form-field" className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={bodyId} className="text-sm leading-snug font-medium wrap-break-word">
          {words.bodyLabel}
        </label>
        <Textarea
          id={bodyId}
          name="body"
          required
          minLength={BODY_MIN}
          maxLength={BODY_MAX}
          rows={5}
          defaultValue={values?.body ?? ""}
          disabled={pending}
          aria-invalid={bodyError === undefined ? undefined : true}
          aria-describedby={bodyDescribed}
        />
        {bodyError === undefined ? null : (
          <p
            id={bodyErrorId}
            data-slot="form-field-error"
            className="flex items-start gap-1.5 text-sm leading-snug text-destructive"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <span className="min-w-0 wrap-break-word">{bodyError}</span>
          </p>
        )}
        <p id={bodyHintId} className="text-sm leading-snug wrap-break-word text-muted-foreground">
          {formatMessage(words.bodyHint, { min: BODY_MIN, max: BODY_MAX }, locale)}
        </p>
      </div>
      <p
        data-slot="review-form-policy"
        className="max-w-prose text-sm text-muted-foreground wrap-anywhere"
      >
        {copy.reviewsSection.policyNotice}
        {policy === undefined ? null : (
          <>
            {" "}
            <Link
              href={policy.href as LinkHref}
              prefetch={prefetch}
              target={policy.external ? "_blank" : undefined}
              newTabLabel={policy.external ? copy.link?.newTab : undefined}
            >
              {copy.reviewsSection.policyLink}
            </Link>
          </>
        )}
      </p>
      {challenge ?? null}
      <Button
        type={pending ? "button" : "submit"}
        size="lg"
        aria-disabled={pending || undefined}
        className="w-fit max-w-full"
      >
        {pending ? words.submitting : words.submit}
      </Button>
    </form>
  );
}

export { BODY_MAX, BODY_MIN, ReviewForm, TITLE_MAX, formatReviewFormError, reviewFormCopy };
export type {
  ReviewFormCopy,
  ReviewFormErrors,
  ReviewFormField,
  ReviewFormFieldError,
  ReviewFormProps,
};
