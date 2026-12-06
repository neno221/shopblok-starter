"use client";

import type { Messages } from "@shopblok/i18n";
import { CardActionsProvider } from "@shopblok/ui/sections/card-actions-context";
import { useMemo, type ReactNode } from "react";
import { productCardActions } from "./compare-card-action";

/**
 * Client-side provider for wishlist card actions inside `ProductCollectionSection` (`tabs` variant),
 * so dynamically fetched tabs 2+ render the same `ProductToggles` hearts as tab 0.
 */
export function WishlistCardActionsProvider({
  market,
  locale,
  wishlistCopy,
  children,
}: {
  market: string;
  locale: string;
  wishlistCopy: Messages["molecules"]["wishlistToggle"];
  children: ReactNode;
}) {
  const cardActions = useMemo(
    () => productCardActions({ market, locale, wishlist: true, wishlistCopy }),
    [market, locale, wishlistCopy],
  );
  return <CardActionsProvider value={cardActions}>{children}</CardActionsProvider>;
}
