// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, minimal (styled for shadcn/ui base-nova),
// ultra-clean: centered `flex flex-col gap-2.5`, square `radius="md"` `bg-muted` picture, crisp
// title and bold tabular-nums price only, with no rating, no swatches, and no badges but sold out.
// A server component: no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import {
  CardMedia,
  CardPrice,
  CardRoot,
  CardTitle,
  cardBadges,
  type ProductCardProps,
} from "./parts";

function ProductCardMinimal({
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
      variant="minimal"
      className={cn("flex flex-col gap-2.5 text-center", className)}
      {...props}
    >
      <CardMedia
        product={product}
        sizes={sizes}
        aspect="square"
        radius="md"
        badges={cardBadges(product, copy.card, { soldOutOnly: true })}
        {...(actions === undefined ? {} : { actions })}
      />
      <div className="flex min-w-0 flex-col items-center gap-1">
        <CardTitle
          product={product}
          heading={heading}
          prefetch={prefetch}
          linkClassName="after:rounded-md"
        />
        <CardPrice
          product={product}
          copy={copy}
          locale={locale}
          className="items-center [&>div]:justify-center"
        />
      </div>
    </CardRoot>
  );
}

export { ProductCardMinimal };
