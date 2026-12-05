// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, quick add. The standard card with a
// form below it: the product's id and a submit button, outside the card's link and above its
// stretched area. `action` is what a `<form action>` takes (M3 passes a server action) and
// `status` is idle, adding, added or error; the button says "Choose options" for a product with
// more than one variant. A server component: the status comes from the caller. T83: a listing whose
// quick view is on passes its trigger (`quickView`), drawn in the form's place.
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
        aspect="tall"
        badges={cardBadges(product, copy.card)}
        {...(actions === undefined ? {} : { actions })}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <CardTitle product={product} heading={heading} prefetch={prefetch} />
        <CardPrice product={product} copy={copy} locale={locale} />
        <CardRating product={product} copy={copy} locale={locale} />
      </div>
      {quickView !== undefined ? (
        quickView
      ) : (
        <CardQuickAdd
          product={product}
          copy={copy}
          locale={locale}
          action={action}
          status={status}
        />
      )}
    </CardRoot>
  );
}

export { ProductCardQuickAdd };
