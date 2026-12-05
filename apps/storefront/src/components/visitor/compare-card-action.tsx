import type { Messages } from "@shopblok/i18n";
import type { ProductCard } from "@shopblok/registry/contracts";
import { ProductToggles } from "./product-toggles";

/** Builds the top-end card Compare toggle for listing & search product cards. */
export function compareCardActions(
  market: string,
  locale: string,
  copy: Messages["molecules"]["compareToggle"],
): (product: ProductCard) => React.ReactNode {
  return function CompareCardAction(product) {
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
        compare
        copy={copy}
      />
    );
  };
}
