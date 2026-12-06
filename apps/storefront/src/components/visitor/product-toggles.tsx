// Shared per-product interactive toggles (M8 T123 CompareToggle + M8 T125 WishlistToggle).
// Returns `null` on SSR and initial hydration, or when no interactive feature is enabled, so static
// HTML and screenshots stay unchanged and toggle UI loads dynamically post-hydration (D168).
"use client";

import type { Messages } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const LazyProductToggles = dynamic(
  () => import("./product-toggles-inner").then((mod) => mod.ProductTogglesInner),
  { ssr: false },
);

const subscribeNothing = () => () => {};
const isClient = () => true;
const isServer = () => false;

export type ProductTogglesProps = {
  market: string;
  locale: string;
  item: CompareItem;
  variantId?: string | null;
  compare?: boolean;
  wishlist?: boolean;
  appearance?: "chip" | "button";
  copy?: Messages["molecules"]["compareToggle"];
  wishlistCopy?: Messages["molecules"]["wishlistToggle"];
  className?: string;
};

export function ProductToggles({
  market,
  locale,
  item,
  variantId = null,
  compare = false,
  wishlist = false,
  appearance = "chip",
  copy,
  wishlistCopy,
  className,
}: ProductTogglesProps) {
  const mounted = useSyncExternalStore(subscribeNothing, isClient, isServer);

  const showCompare = compare && copy !== undefined;
  const showWishlist = wishlist && wishlistCopy !== undefined;

  if (!mounted || (!showCompare && !showWishlist)) return null;

  return (
    <LazyProductToggles
      market={market}
      locale={locale}
      item={item}
      variantId={variantId}
      showCompare={showCompare}
      showWishlist={showWishlist}
      appearance={appearance}
      copy={copy}
      wishlistCopy={wishlistCopy}
      className={className}
    />
  );
}
