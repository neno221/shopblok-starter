// Ours (M8 T124, D162): interactive 1-to-5 star radio group that works without JavaScript.
// Native `<fieldset>` + `<legend>` + 5 `<input type="radio">` in natural 1..5 DOM order inside
// 44 × 44 px `<label>` targets (D32), styled with CSS `:has()` so stars 1..n fill when checked or
// hovered while arrow keys and screen readers move 1 → 5 naturally. Server component.
import { formatMessage, formatNumber, type Messages } from "@shopblok/i18n";
import { cn } from "@shopblok/ui/lib/utils";
import { CircleAlertIcon, StarIcon } from "lucide-react";
import { useId } from "react";
import type * as React from "react";

const STARS = [1, 2, 3, 4, 5] as const;

type RatingInputProps = Omit<React.ComponentProps<"fieldset">, "children" | "onChange"> & {
  /** Radio group field name (`"rating"` by default). */
  name?: string;
  /** Initial checked rating (1..5), uncontrolled so it works without JS. */
  defaultValue?: number;
  /** Whether selecting a rating is required. */
  required?: boolean;
  /** Disables all five star options. */
  disabled?: boolean;
  /** Visible legend; defaults to `copy.legend`. */
  legend?: string;
  /** Localized strings (`atoms.ratingInput`). */
  copy: Messages["atoms"]["ratingInput"];
  /** A BCP 47 tag such as `el-CY`. */
  locale: string;
  /** Validation error message; sets `aria-invalid` and `aria-describedby`. */
  error?: string;
  /** Optional guidance text under the star group. */
  hint?: string;
  /** Optional callback invoked when a radio option is selected. */
  onValueChange?: (value: number) => void;
};

function RatingInput({
  id,
  name = "rating",
  defaultValue,
  required,
  disabled,
  legend,
  copy,
  locale,
  error,
  hint,
  onValueChange,
  className,
  ...props
}: RatingInputProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const errorId = `${baseId}-error`;
  const hintId = `${baseId}-hint`;
  const described = [error === undefined ? null : errorId, hint === undefined ? null : hintId]
    .filter((each) => each !== null)
    .join(" ");
  const initial =
    defaultValue !== undefined &&
    Number.isInteger(defaultValue) &&
    defaultValue >= 1 &&
    defaultValue <= 5
      ? defaultValue
      : undefined;

  const invalid = error !== undefined;
  const describedBy = described === "" ? undefined : described;

  return (
    <fieldset
      id={id}
      role="radiogroup"
      data-slot="rating-input"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
      {...props}
    >
      <legend className="mb-1 text-sm leading-snug font-medium wrap-break-word">
        {legend ?? copy.legend}
      </legend>
      <div data-slot="rating-input-stars" className="flex w-fit max-w-full flex-wrap items-center">
        {STARS.map((stars) => {
          const starId = `${baseId}-${stars}`;
          const label = formatMessage(
            copy.star,
            { stars, count: formatNumber(stars, locale) },
            locale,
          );
          return (
            <label
              key={stars}
              htmlFor={starId}
              data-slot="rating-input-star"
              className={cn(
                "relative flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground transition-colors",
                "has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring",
                "has-[input:checked]:[&_svg]:fill-rating has-[input:checked]:[&_svg]:text-rating",
                "has-[~label_input:checked]:[&_svg]:fill-rating has-[~label_input:checked]:[&_svg]:text-rating",
                disabled
                  ? "cursor-not-allowed opacity-50"
                  : "cursor-pointer hover:[&_svg]:fill-rating hover:[&_svg]:text-rating has-[~label:hover]:[&_svg]:fill-rating has-[~label:hover]:[&_svg]:text-rating",
              )}
            >
              <input
                id={starId}
                type="radio"
                name={name}
                value={String(stars)}
                defaultChecked={initial === stars}
                required={required}
                disabled={disabled}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                onChange={onValueChange === undefined ? undefined : () => onValueChange(stars)}
                className="sr-only"
              />
              <span className="sr-only">{label}</span>
              <StarIcon aria-hidden="true" className="size-6" />
            </label>
          );
        })}
      </div>
      <div aria-live="polite" className="empty:sr-only">
        {error === undefined ? null : (
          <p
            id={errorId}
            data-slot="rating-input-error"
            className="flex items-start gap-1.5 text-sm leading-snug text-destructive"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <span className="min-w-0 wrap-break-word">{error}</span>
          </p>
        )}
      </div>
      {hint === undefined ? null : (
        <p id={hintId} className="text-sm leading-snug wrap-break-word text-muted-foreground">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

export { RatingInput };
export type { RatingInputProps };
