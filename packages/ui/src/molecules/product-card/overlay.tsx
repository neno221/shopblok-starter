// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, overlay (styled for shadcn/ui base-nova)
// Fashion Lookbook: full-bleed 4:5 `rounded-xl overflow-hidden` card with a semantic bottom
// gradient scrim (`from-overlay`) and `overlayTokens` (plus price token remaps) so light overlaid
// text keeps WCAG AA contrast over bright photos. The picture and panel share one grid cell, so the
// panel needs no `position` and the stretched link covers the whole card. A server component: no
// state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import { overlayTokens } from "../../sections/overlay-tokens";
import {
  CardMedia,
  CardPrice,
  CardRoot,
  CardTitle,
  cardBadges,
  type ProductCardProps,
} from "./parts";

function ProductCardOverlay({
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
      variant="overlay"
      className={cn("grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl", className)}
      {...props}
    >
      <CardMedia
        product={product}
        sizes={sizes}
        aspect="portrait"
        radius="xl"
        badges={cardBadges(product, copy.card)}
        {...(actions === undefined ? {} : { actions })}
        className="col-start-1 row-start-1"
      />
      <div
        data-slot="product-card-panel"
        className={cn(
          "z-10 col-start-1 row-start-1 flex min-w-0 flex-col gap-1 self-end bg-linear-to-t from-overlay via-overlay/90 to-transparent px-4 pt-16 pb-4",
          overlayTokens,
          "[--price:var(--overlay-foreground)] [--price-original:var(--overlay-foreground)] [--price-sale:var(--overlay-foreground)]",
        )}
      >
        <CardTitle
          product={product}
          heading={heading}
          prefetch={prefetch}
          className="text-overlay-foreground"
          linkClassName="text-overlay-foreground after:rounded-xl"
        />
        <CardPrice product={product} copy={copy} locale={locale} />
      </div>
    </CardRoot>
  );
}

export { ProductCardOverlay };
