// Client implementation of per-product CompareToggle + WishlistToggle, loaded dynamically by
// `product-toggles.tsx` so toggle UI and localStorage stores stay out of PDP/PLP first-load JS
// (M8 D168).
"use client";

import type { Messages } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { CompareToggle } from "@shopblok/ui/molecules/compare-toggle";
import { WishlistToggle, type WishlistToggleResult } from "@shopblok/ui/molecules/wishlist-toggle";
import { useRef, useState } from "react";
import { MAX_COMPARE, toggleCompareItem, useCompareList } from "../../lib/visitor/compare";
import { setWishlist } from "../../lib/visitor/store";
import { useVisitor } from "../../lib/visitor/use-visitor";
import { toggleGuestWishlist, useGuestWishlist } from "../../lib/visitor/wishlist";

export type ProductTogglesInnerProps = {
  market: string;
  locale: string;
  item: CompareItem;
  variantId?: string | null;
  showCompare: boolean;
  showWishlist: boolean;
  appearance?: "chip" | "button";
  copy?: Messages["molecules"]["compareToggle"];
  wishlistCopy?: Messages["molecules"]["wishlistToggle"];
  className?: string;
};

export function ProductTogglesInner({
  market,
  locale,
  item,
  variantId = null,
  showCompare,
  showWishlist,
  appearance = "chip",
  copy,
  wishlistCopy,
  className,
}: ProductTogglesInnerProps) {
  const items = useCompareList(market);
  const visitor = useVisitor();
  const guestWishlist = useGuestWishlist();
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const wishlistInFlightRef = useRef(false);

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

    if (wishlistInFlightRef.current) return { ok: false, reason: "busy" };
    wishlistInFlightRef.current = true;
    setWishlistBusy(true);
    try {
      const { addWishlistAction, removeWishlistAction } =
        await import("../../lib/actions/wishlist");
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
      wishlistInFlightRef.current = false;
      setWishlistBusy(false);
    }
  }

  return (
    <>
      {showWishlist && wishlistCopy !== undefined ? (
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
      {showCompare && copy !== undefined ? (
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

ProductTogglesInner.displayName = "shopblok:product-toggles-inner";
