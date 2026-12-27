// Ours (T32, SETUP.md "Product molecules (T32)"): ProductCard, horizontal (styled for shadcn/ui base-nova)
// Quick Buy Card: composed with the `Card` primitive (`p-4 sm:p-5 ring-1 ring-foreground/10
// rounded-xl`), 3:4 picture at the inline start, badges, `text-base font-medium` title, large bold
// price, rating, and an optional quick-add form when `action` is supplied. `Card` is static so the
// stretched link covers the whole card. A server component: no state, no event.
import { cn } from "@shopblok/ui/lib/utils";
import { Card } from "@shopblok/ui/primitives/card";
import {
  CARD_ACTIONS_BUTTON_CLASS,
  CardBadges,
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

function ProductCardHorizontal({
  product,
  copy,
  locale,
  sizes,
  heading,
  prefetch,
  actions,
  action,
  status,
  className,
  ...props
}: ProductCardProps & Partial<QuickAddProps>) {
  return (
    <CardRoot
      product={product}
      variant="horizontal"
      className={cn("@container flex flex-col rounded-xl", className)}
      {...props}
    >
      <Card className="flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 @xs:flex-row @xs:items-start @md:gap-5 @md:p-5">
        <CardMedia
          product={product}
          sizes={sizes}
          aspect="tall"
          radius="md"
          className="w-28 max-w-full shrink-0 @md:w-36"
        />
        <div className="flex w-full min-w-0 flex-1 flex-col gap-2">
          {actions === undefined ? (
            <CardBadges badges={cardBadges(product, copy.card)} />
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <CardBadges badges={cardBadges(product, copy.card)} />
              <div
                data-slot="product-card-actions"
                className={cn(
                  "relative z-20 ms-auto flex shrink-0 flex-col items-end gap-4 empty:hidden",
                  CARD_ACTIONS_BUTTON_CLASS,
                )}
              >
                {actions}
              </div>
            </div>
          )}
          <CardTitle
            product={product}
            heading={heading}
            prefetch={prefetch}
            className="text-base font-medium"
            linkClassName="after:rounded-xl"
          />
          <CardPrice product={product} copy={copy} locale={locale} size="lg" />
          <CardRating product={product} copy={copy} locale={locale} />
          {action === undefined ? null : (
            <CardQuickAdd
              product={product}
              copy={copy}
              locale={locale}
              action={action}
              status={status}
              variant="default"
              className="mt-1"
            />
          )}
        </div>
      </Card>
    </CardRoot>
  );
}

export { ProductCardHorizontal };
