// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, standard (styled for shadcn/ui base-nova):
// frameless 4:5 picture (`radius="md"`) with badges top-start over it, then title (two lines at
// most), bold tabular-nums price and rating. The card is one link, stretched over the whole card.
// A server component: no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import {
  CardMedia,
  CardPrice,
  CardRating,
  CardRoot,
  CardTitle,
  cardBadges,
  type ProductCardProps,
} from "./parts";

function ProductCardStandard({
  product,
  copy,
  locale,
  sizes,
  heading,
  prefetch,
  titleLines = 2,
  actions,
  className,
  ...props
}: ProductCardProps) {
  return (
    <CardRoot
      product={product}
      variant="standard"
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
        <CardTitle product={product} heading={heading} prefetch={prefetch} lines={titleLines} />
        <CardPrice product={product} copy={copy} locale={locale} />
        <CardRating product={product} copy={copy} locale={locale} />
      </div>
    </CardRoot>
  );
}

export { ProductCardStandard };
