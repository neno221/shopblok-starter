// Shared per-product interactive toggles (M8 T123 CompareToggle + M8 T125 WishlistToggle).
// Returns `null` on SSR and initial hydration, or when no interactive feature is enabled, so static
// HTML and screenshots stay unchanged and toggles appear once hydrated.
"use client";

import type { Messages } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { CompareToggle } from "@shopblok/ui/molecules/compare-toggle";
import { WishlistToggle, type WishlistToggleResult } from "@shopblok/ui/molecules/wishlist-toggle";
import { useState, useSyncExternalStore } from "react";
import { addWishlistAction, removeWishlistAction } from "../../lib/actions/wishlist";
import { MAX_COMPARE, toggleCompareItem, useCompareList } from "../../lib/visitor/compare";
import { setWishlist } from "../../lib/visitor/store";
import { useVisitor } from "../../lib/visitor/use-visitor";
import { toggleGuestWishlist, useGuestWishlist } from "../../lib/visitor/wishlist";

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
  const items = useCompareList(market);
  const visitor = useVisitor();
  const guestWishlist = useGuestWishlist();
  const [wishlistBusy, setWishlistBusy] = useState(false);

  const showCompare = compare && copy !== undefined;
  const showWishlist = wishlist && wishlistCopy !== undefined;

  if (!mounted || (!showCompare && !showWishlist)) return null;

  const comparePressed = items.some((entry) => entry.id === item.id);
  const compareFull = !comparePressed && items.length >= MAX_COMPARE;

  const signedIn = visitor !== "unknown" && visitor.customer !== null;
  const wishlistPressed = signedIn
    ? visitor.wishlist.includes(item.id)
    : guestWishlist.some((entry) => entry.productId === item.id);

  async function handleWishlistToggle(): Promise<WishlistToggleResult> {
    if (!signedIn) {
      const result = toggleGuestWishlist(item.id, variantId);
      if (result.ok) {
        setWishlist(result.productIds);
        return { ok: true, action: result.action };
      }
      return { ok: false, reason: result.reason === "full" ? "full" : "error" };
    }

    setWishlistBusy(true);
    try {
      const result = wishlistPressed
        ? await removeWishlistAction({ market, productId: item.id })
        : await addWishlistAction({ market, productId: item.id, variantId });
      if (result.ok) {
        setWishlist(result.data.productIds);
        return { ok: true, action: wishlistPressed ? "removed" : "added" };
      }
      if (result.form === "rejected" && result.message?.includes("100")) {
        return { ok: false, reason: "full" };
      }
      return { ok: false, reason: "error" };
    } catch {
      return { ok: false, reason: "error" };
    } finally {
      setWishlistBusy(false);
    }
  }

  return (
    <>
      {showWishlist ? (
        <WishlistToggle
          productTitle={item.title}
          pressed={wishlistPressed}
          busy={wishlistBusy}
          appearance={appearance}
          overPicture={appearance === "chip"}
          copy={wishlistCopy}
          locale={locale}
          onToggle={handleWishlistToggle}
          className={className}
        />
      ) : null}
      {showCompare ? (
        <CompareToggle
          productTitle={item.title}
          pressed={comparePressed}
          count={items.length}
          max={MAX_COMPARE}
          full={compareFull}
          appearance={appearance}
          copy={copy}
          locale={locale}
          onToggle={() => toggleCompareItem(market, item)}
          className={className}
        />
      ) : null}
    </>
  );
}
