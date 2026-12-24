// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, bordered. ReUI Nova `product-card-2` /
// `product-grid-1`: composed with the `Card` primitive (`rounded-xl ring-1 ring-foreground/10`, no
// heavy hover shadow), flush 4:5 top picture, and `p-4` details with title, price, rating and
// swatches. `Card` is static so the stretched link's focus ring frames the whole card. A server
// component: no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import { Card } from "@shopblok/ui/primitives/card";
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

function ProductCardBordered({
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
      variant="bordered"
      className={cn("flex flex-col rounded-xl", className)}
      {...props}
    >
      <Card className="flex-1 gap-0 overflow-hidden rounded-xl bg-card py-0 pt-0 ring-1 ring-foreground/10">
        <CardMedia
          product={product}
          sizes={sizes}
          aspect="portrait"
          radius="none"
          badges={cardBadges(product, copy.card)}
          {...(actions === undefined ? {} : { actions })}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-4">
          <CardTitle
            product={product}
            heading={heading}
            prefetch={prefetch}
            className="text-base font-medium"
            linkClassName="after:rounded-xl"
          />
          <CardPrice product={product} copy={copy} locale={locale} />
          <CardRating product={product} copy={copy} locale={locale} />
          <CardSwatches product={product} copy={copy} locale={locale} className="pt-0.5" />
        </div>
      </Card>
    </CardRoot>
  );
}

export { ProductCardBordered };
