// Ours, on the tokens and Lucide StarIcon (shadcn/ui base-nova styling). Read-only star rating.
// Server Component with no client state or click handlers. Rounds values to the nearest half star
// (treating non-finite inputs as 0), draws empty stars in `text-border` and filled stars in
// `fill-rating text-rating`, clips partial stars from inline-start for RTL mirroring, exposes one
// `role="img"` named by the required `label` prop, and renders optional locale-formatted `valueText`.
import { cva, type VariantProps } from "class-variance-authority";
import { StarIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@shopblok/ui/lib/utils";

const ratingVariants = cva("inline-flex items-center", {
  variants: {
    size: {
      sm: "gap-2",
      default: "gap-2.5",
      lg: "gap-3",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

const starVariants = cva("", {
  variants: {
    size: {
      sm: "size-4",
      default: "size-5",
      lg: "size-6",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

const valueVariants = cva("font-medium text-muted-foreground tabular-nums", {
  variants: {
    size: {
      sm: "text-xs",
      default: "text-sm",
      lg: "text-base",
    },
  },
  defaultVariants: {
    size: "default",
  },
});

type RatingProps = Omit<React.ComponentProps<"div">, "children" | "role" | "aria-label"> &
  VariantProps<typeof ratingVariants> & {
    /** The value, from 0 to `max`; shown to the nearest half star. */
    value: number;
    /** The number of stars. */
    max?: number;
    /** The accessible name of the whole rating ("4.5 out of 5", in the page's language). */
    label: string;
    /** The number drawn beside the stars, formatted for the locale ("4,6"). Hidden from assistive technology: `label` says it. */
    valueText?: string;
  };

function Rating({ value, max = 5, label, valueText, size, className, ...props }: RatingProps) {
  // Treat non-finite values (e.g. 0 / 0 with no reviews) as 0 so width never becomes invalid CSS.
  const finite = Number.isFinite(value) ? value : 0;
  const starCount = Number.isFinite(max) && max > 0 ? max : 0;
  const shown = Math.min(Math.max(Math.round(finite * 2) / 2, 0), starCount);

  return (
    <div
      data-slot="rating"
      role="img"
      aria-label={label}
      className={cn(ratingVariants({ size }), className)}
      {...props}
    >
      <div className="flex items-center" aria-hidden="true">
        {Array.from({ length: starCount }, (_, index) => {
          const fill = Math.min(Math.max(shown - index, 0), 1) * 100;
          return (
            <div key={index} className="relative">
              <StarIcon
                data-slot="rating-star-empty"
                className={cn(starVariants({ size }), "text-border")}
              />
              <div
                className="absolute inset-y-0 start-0 overflow-hidden"
                style={{ width: `${fill}%` }}
              >
                <StarIcon
                  data-slot="rating-star-filled"
                  className={cn(
                    starVariants({ size }),
                    "absolute inset-y-0 start-0 fill-rating text-rating",
                  )}
                />
              </div>
            </div>
          );
        })}
      </div>
      {valueText ? (
        <span data-slot="rating-value" aria-hidden="true" className={valueVariants({ size })}>
          {valueText}
        </span>
      ) : null}
    </div>
  );
}

export { Rating };
export type { RatingProps };
