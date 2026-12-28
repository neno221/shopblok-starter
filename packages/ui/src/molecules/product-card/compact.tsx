// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, compact (styled for shadcn/ui base-nova)
// Frame tray: `Frame` (`bg-muted/50 rounded-xl p-[3px] gap-[3px]`) wrapping a flush square
// `FramePanel` photo above a crisp `FramePanel` with one-line title, small price, sold-out badge
// and swatches. `Frame` and `FramePanel` override `relative` with `static` so the stretched link
// covers the entire card. Actions sit directly on the root outside `CardMedia`. A server component:
// no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import { Frame, FramePanel } from "@shopblok/ui/primitives/frame";
import {
  CARD_ACTIONS_BUTTON_CLASS,
  CardBadges,
  CardMedia,
  CardPrice,
  CardRoot,
  CardSwatches,
  CardTitle,
  cardBadges,
  type ProductCardProps,
} from "./parts";

function ProductCardCompact({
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
      variant="compact"
      className={cn("flex flex-col rounded-xl", className)}
      {...props}
    >
      <Frame className="static flex-1">
        <FramePanel className="static grow-0 p-0">
          <CardMedia product={product} sizes={sizes} aspect="square" radius="none" />
        </FramePanel>
        <FramePanel className="static flex flex-col gap-1.5 p-3">
          <CardTitle
            product={product}
            heading={heading}
            prefetch={prefetch}
            lines={1}
            linkClassName="flex items-center after:rounded-xl"
          />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <CardPrice product={product} copy={copy} locale={locale} size="sm" />
            <CardBadges badges={cardBadges(product, copy.card, { soldOutOnly: true })} />
          </div>
          <CardSwatches product={product} copy={copy} locale={locale} className="pt-0.5" />
        </FramePanel>
      </Frame>
      {actions === undefined ? null : (
        <div
          data-slot="product-card-actions"
          className={cn(
            "absolute end-2.5 top-2.5 z-20 flex flex-col items-end gap-4 empty:hidden",
            CARD_ACTIONS_BUTTON_CLASS,
          )}
        >
          {actions}
        </div>
      )}
    </CardRoot>
  );
}

export { ProductCardCompact };
