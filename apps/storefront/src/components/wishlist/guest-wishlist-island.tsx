// Ours (M8 T126, D164): Client island for `/wishlist` when browsing as a guest.
// Before hydration (and when JavaScript is disabled), renders the browser-storage notice and sign-in
// link. After hydration, reads `shopblok:wishlist` from `localStorage`, resolves live prices and
// stock via `renderGuestWishlist`, and handles remove & add-to-cart directly. Never imported in
// `[market]/layout.tsx` (D168).
"use client";

import { formatMessage } from "@shopblok/i18n/format";
import type { VariantOf } from "@shopblok/registry/contracts";
import { minutesToWait } from "@shopblok/ui/lib/refusal";
import { FormAlert } from "@shopblok/ui/templates/form-parts";
import { WishlistContent, type WishlistCopy } from "@shopblok/ui/templates/wishlist";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { addToCart } from "../../lib/actions/cart";
import { renderGuestWishlist } from "../../lib/actions/wishlist";
import type { GuestWishlistAnswer } from "../../lib/actions/wishlist-handlers";
import { announceAdded } from "../../lib/visitor/cart-events";
import { setCartCount, setWishlist } from "../../lib/visitor/store";
import { toggleGuestWishlist, useGuestWishlist } from "../../lib/visitor/wishlist";

const subscribeNothing = () => () => {};
const isClient = () => true;
const isServer = () => false;

export type GuestWishlistIslandProps = {
  market: string;
  initialVariant: VariantOf<"wishlist">;
  continueHref: string;
  loginHref: string;
  copy: WishlistCopy;
  locale: string;
  prefetch?: boolean | null;
};

export function GuestWishlistIsland({
  market,
  initialVariant,
  continueHref,
  loginHref,
  copy,
  locale,
  prefetch,
}: GuestWishlistIslandProps) {
  const mounted = useSyncExternalStore(subscribeNothing, isClient, isServer);
  const guestItems = useGuestWishlist();
  const requestKey = useMemo(
    () => guestItems.map((item) => `${item.productId}:${item.variantId ?? ""}`).join(","),
    [guestItems],
  );
  const [resolved, setResolved] = useState<{
    key: string;
    answer: GuestWishlistAnswer | null;
    failed?: boolean;
  } | null>(null);
  const [actionError, setActionError] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    if (!mounted || guestItems.length === 0) return;
    let active = true;
    const payload = guestItems.map(({ productId, variantId }) => ({
      productId,
      ...(variantId === undefined ? {} : { variantId }),
    }));
    renderGuestWishlist(market, payload).then(
      (answer) => {
        if (active) setResolved({ key: requestKey, answer, failed: false });
      },
      () => {
        if (active) setResolved({ key: requestKey, answer: null, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [mounted, market, guestItems, requestKey]);

  if (!mounted) {
    return (
      <WishlistContent
        variant={initialVariant}
        items={[]}
        continueHref={continueHref}
        loginHref={loginHref}
        noScriptGuest
        copy={copy}
        locale={locale}
        prefetch={prefetch}
      />
    );
  }

  if (guestItems.length === 0) {
    return (
      <WishlistContent
        variant={resolved?.answer?.variant ?? initialVariant}
        items={[]}
        continueHref={continueHref}
        copy={copy}
        locale={locale}
        prefetch={prefetch}
      />
    );
  }

  const activeIds = new Set(guestItems.map((item) => item.productId));
  const items = (resolved?.answer?.items ?? []).filter((item) => activeIds.has(item.id));
  const variant = resolved?.answer?.variant ?? initialVariant;
  const isCurrentKey = resolved?.key === requestKey;

  const handleRemove = (data: FormData) => {
    setActionError(null);
    const productId = data.get("productId");
    if (typeof productId !== "string") return;
    const outcome = toggleGuestWishlist(productId);
    if (outcome.ok) setWishlist(outcome.productIds);
  };

  const handleAddToCart = async (data: FormData) => {
    setActionError(null);
    const variantId = data.get("variantId");
    const quantity = Number(data.get("quantity") ?? 1);
    if (typeof variantId !== "string" || variantId === "") return;
    const result = await addToCart({
      market,
      variantId,
      quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    });
    if (result.ok) {
      setCartCount(result.data.count);
      announceAdded(result.data.line.id);
    } else if (result.form === "too-many") {
      setActionError({
        key: requestKey,
        message: formatMessage(
          copy.formErrors["too-many"],
          { minutes: minutesToWait(result.retryAfter) },
          locale,
        ),
      });
    } else if (result.form === "unavailable") {
      setActionError({ key: requestKey, message: copy.formErrors.unavailable });
    } else {
      setActionError({ key: requestKey, message: copy.cartErrors.rejected });
    }
  };

  if (isCurrentKey && resolved.failed && items.length === 0) {
    return <FormAlert slot="wishlist-error">{copy.formErrors.unavailable}</FormAlert>;
  }

  if (!isCurrentKey && items.length === 0) {
    return null;
  }

  const errorMessage = actionError?.key === requestKey ? actionError.message : undefined;

  return (
    <>
      {items.length > 0 ? (
        <p data-slot="wishlist-count" className="text-sm text-muted-foreground tabular-nums">
          {formatMessage(copy.wishlist.count, { count: items.length }, locale)}
        </p>
      ) : null}
      <WishlistContent
        variant={variant}
        items={items}
        continueHref={continueHref}
        copy={copy}
        locale={locale}
        errorMessage={errorMessage}
        addToCartAction={handleAddToCart}
        removeAction={handleRemove}
        prefetch={prefetch}
      />
    </>
  );
}
