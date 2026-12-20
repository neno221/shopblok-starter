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
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ removedId: string; index: number } | null>(null);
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
  const [announcement, setAnnouncement] = useState<{ text: string; seq: number }>({
    text: "",
    seq: 0,
  });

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

  const activeIds = useMemo(() => new Set(guestItems.map((item) => item.productId)), [guestItems]);
  const items = useMemo(
    () => (resolved?.answer?.items ?? []).filter((item) => activeIds.has(item.id)),
    [resolved, activeIds],
  );
  const variant = resolved?.answer?.variant ?? initialVariant;
  const isCurrentKey = resolved?.key === requestKey;
  const isEmpty = mounted && guestItems.length === 0;
  const isFailed =
    mounted && !isEmpty && isCurrentKey && Boolean(resolved?.failed) && items.length === 0;
  const isLoading = mounted && !isEmpty && !isCurrentKey && items.length === 0;

  useEffect(() => {
    const pending = pendingFocus.current;
    if (!mounted || pending === null) return;
    if (items.some((item) => item.id === pending.removedId)) return;
    pendingFocus.current = null;
    const container = rootRef.current;
    if (container === null) return;
    const removeButtons = container.querySelectorAll<HTMLButtonElement>(
      '[data-slot="wishlist-remove"]',
    );
    if (removeButtons.length > 0) {
      const target = removeButtons[Math.min(pending.index, removeButtons.length - 1)];
      target?.focus();
      return;
    }
    const emptyAction = container.querySelector<HTMLElement>(
      '[data-slot="wishlist-empty"] a, [data-slot="wishlist-empty"] button',
    );
    if (emptyAction !== null) {
      emptyAction.focus();
      return;
    }
    const heading = document.querySelector<HTMLElement>('[data-slot="wishlist-title"], h1');
    if (heading !== null) {
      if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
      heading.focus();
    }
  }, [mounted, guestItems, items]);

  const announce = (text: string) => {
    setAnnouncement((prev) => ({ text, seq: prev.seq + 1 }));
  };

  const handleRemove = (data: FormData) => {
    setActionError(null);
    const productId = data.get("productId");
    if (typeof productId !== "string") return;
    const idx = items.findIndex((item) => item.id === productId);
    const title = idx >= 0 ? items[idx]?.title : undefined;
    if (idx >= 0) pendingFocus.current = { removedId: productId, index: idx };
    const outcome = toggleGuestWishlist(productId);
    if (outcome.ok) {
      setWishlist(outcome.productIds);
      if (title !== undefined) {
        announce(formatMessage(copy.wishlist.removed, { title }, locale));
      }
    } else {
      pendingFocus.current = null;
      announce(copy.wishlist.error);
    }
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

  const errorMessage = actionError?.key === requestKey ? actionError.message : undefined;
  const statusContent = !mounted ? null : isLoading ? (
    copy.wishlist.loading
  ) : isFailed ? (
    copy.wishlist.error
  ) : announcement.text !== "" ? (
    <span key={announcement.seq}>{announcement.text}</span>
  ) : null;

  let body: React.ReactNode;
  if (!mounted) {
    body = (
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
  } else if (isEmpty) {
    body = (
      <WishlistContent
        variant={variant}
        items={[]}
        continueHref={continueHref}
        copy={copy}
        locale={locale}
        prefetch={prefetch}
      />
    );
  } else if (isFailed) {
    body = <FormAlert slot="wishlist-error">{copy.formErrors.unavailable}</FormAlert>;
  } else if (isLoading) {
    body = null;
  } else {
    body = (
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

  return (
    <div
      ref={rootRef}
      aria-busy={isLoading || undefined}
      className="flex min-w-0 flex-col gap-6 md:gap-8"
    >
      <p role="status" aria-live="polite" data-slot="wishlist-status" className="sr-only">
        {statusContent}
      </p>
      {body}
    </div>
  );
}
