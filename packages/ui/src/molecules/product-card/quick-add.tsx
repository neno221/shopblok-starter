// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, quick add. ReUI Nova `product-grid-3` /
// `product-card-7`: frameless 4:5 `radius="md"` picture, title, rating, bold price, subtle dashed
// divider, and full-width 32px `Button` quick-add form outside and above the stretched link. T83: a
// listing whose quick view is on passes its trigger (`quickView`), drawn in the form's place.
// A server component: the status comes from the caller.
import { cn } from "@shopblok/ui/lib/utils";
import {
  CardMedia,
  CardPrice,
  CardQuickAdd,
  CardRating,
  CardRoot,
  CardTitle,
  cardBadges,
  type ProductCardProps,
  type QuickAddProps,
} from "./parts";
import type * as React from "react";

function ProductCardQuickAdd({
  product,
  copy,
  locale,
  sizes,
  heading,
  prefetch,
  action,
  status,
  quickView,
  actions,
  className,
  ...props
}: ProductCardProps &
  (
    | (QuickAddProps & { quickView?: undefined })
    | {
        /** The quick view's trigger (T83), drawn instead of the add's form, which then has none. */
        quickView: React.ReactNode;
        action?: undefined;
        status?: undefined;
      }
  )) {
  return (
    <CardRoot
      product={product}
      variant="quick-add"
      className={cn("flex flex-col gap-3", className)}
      {...props}
    >
      <CardMedia
        product={product}
        sizes={sizes}
        aspect="portrait"
        radius="md"
        badges={cardBadges(product, copy.card)}
        {...(actions === undefined ? {} : { actions })}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <CardTitle product={product} heading={heading} prefetch={prefetch} />
        <CardRating product={product} copy={copy} locale={locale} />
        <CardPrice product={product} copy={copy} locale={locale} />
      </div>
      <div className="mt-auto border-t border-dashed border-foreground/20 pt-3">
        {quickView !== undefined ? (
          quickView
        ) : (
          <CardQuickAdd
            product={product}
            copy={copy}
            locale={locale}
            action={action}
            status={status}
            variant="default"
          />
        )}
      </div>
    </CardRoot>
  );
}

export { ProductCardQuickAdd };
