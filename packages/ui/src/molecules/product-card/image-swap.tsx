// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, image swap (styled for shadcn/ui base-nova)
// Shop-the-Look: 4:5 `radius="lg"` picture that cross-fades (`duration-500 ease-out`) to the
// product's second image while hovered or focused, with CSS only (`group-hover`, `group-focus-within`).
// The second picture is `display: none` unless the screen has hover and motion is not reduced, so a
// touch screen or a reader who asks for reduced motion never downloads it. The second picture is
// decoration (`alt=""`, hidden from assistive technology). A floating pill shows display-only
// swatches when the product has them. A server component: no state, no event.
import { Image } from "@shopblok/ui/atoms/image";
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

function ProductCardImageSwap({
  product,
  copy,
  locale,
  sizes,
  heading,
  prefetch,
  swapped = false,
  actions,
  className,
  ...props
}: ProductCardProps & {
  /** Draw the second picture, as on hover (also under reduced motion). */
  swapped?: boolean;
}) {
  const second = product.images[1];
  return (
    <CardRoot
      product={product}
      variant="image-swap"
      className={cn("flex flex-col gap-3", className)}
      {...props}
    >
      <CardMedia
        product={product}
        sizes={sizes}
        aspect="portrait"
        radius="lg"
        badges={cardBadges(product, copy.card)}
        {...(actions === undefined ? {} : { actions })}
      >
        {second === undefined ? null : (
          <div
            data-slot="product-card-swap-image"
            data-swap-image=""
            data-swapped={swapped ? "" : undefined}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out motion-reduce:transition-none",
              swapped
                ? "opacity-100"
                : "hidden opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100 [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:block",
            )}
          >
            <Image
              src={second.src}
              alt=""
              sizes={sizes}
              ratio="portrait"
              radius="lg"
              imageClassName="transition-transform duration-500 ease-out group-hover/card:scale-105 motion-reduce:transition-none motion-reduce:group-hover/card:scale-100"
            />
          </div>
        )}
        {product.swatches.length === 0 ? null : (
          <div
            data-slot="product-card-swatch-pill"
            className="pointer-events-none absolute start-2.5 bottom-2.5 rounded-full bg-background/95 px-2 py-1 ring-1 ring-foreground/10"
          >
            <CardSwatches
              product={product}
              copy={copy}
              locale={locale}
              className="gap-1 [&_li>span]:size-3.5"
            />
          </div>
        )}
      </CardMedia>
      <div className="flex min-w-0 flex-col gap-1.5">
        <CardTitle
          product={product}
          heading={heading}
          prefetch={prefetch}
          linkClassName="after:rounded-lg"
        />
        <CardPrice product={product} copy={copy} locale={locale} />
        <CardRating product={product} copy={copy} locale={locale} />
      </div>
    </CardRoot>
  );
}

export { ProductCardImageSwap };
