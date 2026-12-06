import type { Messages } from "@shopblok/i18n";
import type { ProductCard } from "@shopblok/registry/contracts";
import { ProductToggles } from "./product-toggles";

export type CardActionsConfig = {
  market: string;
  locale: string;
  compare?: boolean;
  wishlist?: boolean;
  compareCopy?: Messages["molecules"]["compareToggle"];
  wishlistCopy?: Messages["molecules"]["wishlistToggle"];
};

/** Builds the card actions (Wishlist and/or Compare toggles) for product cards. */
export function productCardActions({
  market,
  locale,
  compare = false,
  wishlist = false,
  compareCopy,
  wishlistCopy,
}: CardActionsConfig): (product: ProductCard) => React.ReactNode {
  return function CardAction(product) {
    const image = product.images[0];
    return (
      <ProductToggles
        market={market}
        locale={locale}
        item={{
          id: product.id,
          title: product.title,
          href: product.href,
          ...(image === undefined ? {} : { image }),
        }}
        variantId={product.variantId ?? null}
        compare={compare}
        wishlist={wishlist}
        {...(compareCopy === undefined ? {} : { copy: compareCopy })}
        {...(wishlistCopy === undefined ? {} : { wishlistCopy })}
      />
    );
  };
}

/** Builds the top-end card Compare toggle for listing & search product cards. */
export function compareCardActions(
  market: string,
  locale: string,
  copy: Messages["molecules"]["compareToggle"],
): (product: ProductCard) => React.ReactNode {
  return productCardActions({ market, locale, compare: true, compareCopy: copy });
}
