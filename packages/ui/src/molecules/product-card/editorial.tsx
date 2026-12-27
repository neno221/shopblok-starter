// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, editorial (styled for shadcn/ui base-nova)
// editorial story: tall 2:3 picture (`radius="lg"`), hairline `border-t border-border pt-3`,
// `text-base font-medium` title, large bold price and rating. A server component: no state, no
// event.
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

function ProductCardEditorial({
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
      variant="editorial"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    >
      <CardMedia
        product={product}
        sizes={sizes}
        aspect="editorial"
        radius="lg"
        badges={cardBadges(product, copy.card)}
        {...(actions === undefined ? {} : { actions })}
      />
      <div className="flex min-w-0 flex-col gap-2 border-t border-border pt-3">
        <CardTitle
          product={product}
          heading={heading}
          prefetch={prefetch}
          className="text-base leading-snug font-medium tracking-tight"
          linkClassName="after:rounded-lg"
        />
        <CardPrice product={product} copy={copy} locale={locale} size="lg" />
        <CardRating product={product} copy={copy} locale={locale} />
      </div>
    </CardRoot>
  );
}

export { ProductCardEditorial };
