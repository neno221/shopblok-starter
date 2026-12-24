// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, swatches. ReUI Nova `product-card-2` /
// `product-grid-1`: frameless 4:5 `radius="md"` picture, display-only 18px colour discs above the
// title, bold tabular-nums price and rating. A server component: no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import {
  CardMedia,
  CardPrice,
  CardRating,
  CardRoot,
  CardSwatches,
  CardTitle,
  cardBadges,
  type ProductCardProps,
} from "./parts";

function ProductCardSwatches({
  product,
  copy,
  locale,
  sizes,
  heading,
  prefetch,
  actions,
  className,
  ...props
}: ProductCardProps) {
  return (
    <CardRoot
      product={product}
      variant="swatches"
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
      <div className="flex min-w-0 flex-col gap-1.5">
        <CardSwatches product={product} copy={copy} locale={locale} className="py-0.5" />
        <CardTitle product={product} heading={heading} prefetch={prefetch} />
        <CardPrice product={product} copy={copy} locale={locale} />
        <CardRating product={product} copy={copy} locale={locale} />
      </div>
    </CardRoot>
  );
}

export { ProductCardSwatches };
