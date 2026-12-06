"use client";

import type { Messages } from "@shopblok/i18n";
import type { CompareItem, ProductDetail, VariantSelection } from "@shopblok/registry/contracts";
import { BuyBox, type AddStatus, type BuyBoxCopy } from "@shopblok/ui/organisms/buy-box";
import { stickyFor, variantFor } from "@shopblok/ui/organisms/buy-box-choice";
import {
  MobileStickyATC,
  type MobileStickyATCProps,
} from "@shopblok/ui/organisms/mobile-sticky-atc";
import type { ProductDetailIds } from "@shopblok/ui/templates/product-detail";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { addToCart } from "../../lib/actions/cart";
import { trackAdded } from "../../lib/analytics/events";
import { track } from "../../lib/analytics/track";
import { defaultSelection, selectionForVariant } from "../../lib/view-models/product-page";
import { announceAdded } from "../../lib/visitor/cart-events";
import { setCartCount } from "../../lib/visitor/store";
import { expressLineItemsFor } from "../checkout/stripe/stripe-options";
import { ProductToggles } from "../visitor/product-toggles";
import { publishChoice } from "./choice-store";

// Loaded only once the buy box is in view with a purchasable variant, keeping ExpressCheckoutIsland
// and Stripe.js out of the product page's first load (M8 D168).
const LazyExpressCheckout = dynamic(
  () => import("../checkout/stripe/express").then((mod) => mod.ExpressCheckoutIsland),
  { ssr: false },
);

export type BuyBoxExpressConfig = {
  publishableKey: string;
  countries: string[];
  words: {
    title: string;
    address: string;
    changed: string;
    failed: string;
    declined: string;
    unpaid: string;
    rejected: string;
    tooMany: string;
  };
};

export type BuyBoxIslandProps = {
  product: ProductDetail;
  notes: string[];
  maxQuantity: number;
  market: string;
  locale: string;
  copy: { buyBox: BuyBoxCopy; sticky: MobileStickyATCProps["copy"] };
  ids: ProductDetailIds;
  /** Present when Stripe is enabled in the region and the PDP express switch is on (M8 D166). */
  express?: BuyBoxExpressConfig;
  /** Present when `features.compare` is on (M8 T123). */
  compare?: { item: CompareItem; copy: Messages["molecules"]["compareToggle"] };
  /** Present when `features.wishlist` is on (M8 T125). */
  wishlist?: { item: CompareItem; copy: Messages["molecules"]["wishlistToggle"] };
};

/** Updates the page's query parameters via `replaceState` without reloading. */
function writeUrl(mutate: (params: URLSearchParams) => void): void {
  const url = new URL(window.location.href);
  mutate(url.searchParams);
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

/** The URL's `variant` for a choice: the variant it names, or none for a choice still missing one. */
function writeVariant(variantId: string | null): void {
  writeUrl((params) => {
    if (variantId === null) params.delete("variant");
    else params.set("variant", variantId);
    params.delete("express");
  });
}

export function BuyBoxIsland({
  product,
  notes,
  maxQuantity,
  market,
  locale,
  copy,
  ids,
  express,
  compare,
  wishlist,
}: BuyBoxIslandProps) {
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("variant");
  const expressStatus = searchParams.get("express");
  const selectionOf = (variantId: string | null) =>
    selectionForVariant(product, variantId) ?? defaultSelection(product);
  const [written, setWritten] = useState(fromUrl);
  const [selection, setSelection] = useState<VariantSelection>(() => selectionOf(fromUrl));
  const [current, setCurrent] = useState<VariantSelection>(selection);
  const [quantity, setQuantity] = useState(1);
  const [inView, setInView] = useState(false);
  const [followedExpress, setFollowedExpress] = useState(expressStatus);
  const [expressDismissed, setExpressDismissed] = useState(false);

  if (expressStatus !== followedExpress) {
    setFollowedExpress(expressStatus);
    setExpressDismissed(false);
  }

  if (fromUrl !== written) {
    // Another variant was put in the URL from outside this box: it is the choice now.
    const next = selectionOf(fromUrl);
    setWritten(fromUrl);
    setSelection(next);
    setCurrent(next);
  }

  useEffect(() => {
    publishChoice(product.id, current);
  }, [product.id, current]);

  // Mount the PDP express island only once the buy box is in view (M8 D166).
  useEffect(() => {
    if (express === undefined || inView) return;
    const target = document.getElementById(ids.button);
    if (target === null || typeof IntersectionObserver === "undefined") {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setInView(true);
      });
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "100px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [express, ids.button, inView]);

  // D124: the product page seen (only with a PostHog key and the visitor's consent).
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    track("product_viewed", { product_id: product.id, product: product.handle });
  }, [product.id, product.handle]);

  const [status, submit, pending] = useActionState(
    async (_previous: AddStatus, form: FormData): Promise<AddStatus> => {
      setExpressDismissed(true);
      writeUrl((params) => {
        params.delete("express");
      });
      const result = await addToCart({
        market,
        variantId: form.get("variantId"),
        quantity: form.get("quantity"),
      });
      if (!result.ok) return "error";
      setCartCount(result.data.count);
      announceAdded(result.data.line.id);
      trackAdded(result.data.line, form.get("quantity"), "product_page");
      return "added";
    },
    "idle",
  );

  function choose(next: VariantSelection) {
    const variantId = variantFor(product, next)?.id ?? null;
    // The box's own prop follows too: a later link back to the variant it opened on is then a
    // change BuyBox sees, and it draws the link's choice instead of keeping this one.
    setSelection(next);
    setCurrent(next);
    setWritten(variantId);
    setExpressDismissed(true);
    writeVariant(variantId);
  }

  const chosenVariant = variantFor(product, current);
  const clampedQuantity = Math.max(1, Math.min(quantity, maxQuantity));
  const canExpress =
    express !== undefined &&
    inView &&
    chosenVariant !== undefined &&
    chosenVariant.available &&
    chosenVariant.price.amount > 0;

  const lineAmount = chosenVariant ? chosenVariant.price.amount * clampedQuantity : 0;
  const lineCurrency = chosenVariant?.price.currencyCode ?? product.price.price.currencyCode;
  const expressLineItems = useMemo(() => {
    if (!canExpress || chosenVariant === undefined) return undefined;
    const name = clampedQuantity > 1 ? `${product.title} × ${clampedQuantity}` : product.title;
    return expressLineItemsFor([{ name, amount: lineAmount }], lineCurrency, lineAmount);
  }, [canExpress, chosenVariant, clampedQuantity, lineAmount, lineCurrency, product.title]);

  const expressError =
    !expressDismissed &&
    express !== undefined &&
    (expressStatus === "declined" || expressStatus === "unpaid" || expressStatus === "rejected")
      ? express.words[expressStatus]
      : undefined;

  const expressNode =
    canExpress && chosenVariant !== undefined && express !== undefined ? (
      <LazyExpressCheckout
        placement="buy-box"
        market={market}
        publishableKey={express.publishableKey}
        locale={locale}
        currency={lineCurrency}
        amount={lineAmount}
        countries={express.countries}
        {...(expressLineItems === undefined ? {} : { lineItems: expressLineItems })}
        buyNow={{
          productHandle: product.handle,
          variantId: chosenVariant.id,
          quantity: clampedQuantity,
        }}
        words={{
          title: express.words.title,
          address: express.words.address,
          changed: express.words.changed,
          failed: express.words.failed,
          tooMany: express.words.tooMany,
        }}
      />
    ) : undefined;

  // The wrapper says the island has replaced the server's buy box (a test waits for it).
  return (
    <div data-slot="buy-box-island" className="contents">
      <BuyBox
        product={product}
        selection={selection}
        quantity={1}
        maxQuantity={maxQuantity}
        notes={notes}
        copy={copy.buyBox}
        locale={locale}
        action={submit}
        onSelectionChange={choose}
        onQuantityChange={setQuantity}
        express={expressNode}
        {...(expressError === undefined ? {} : { expressError })}
        {...(compare === undefined && wishlist === undefined
          ? {}
          : {
              actions: (
                <ProductToggles
                  market={market}
                  locale={locale}
                  item={(wishlist ?? compare)!.item}
                  variantId={chosenVariant?.id ?? null}
                  compare={compare !== undefined}
                  wishlist={wishlist !== undefined}
                  appearance="button"
                  copy={compare?.copy}
                  wishlistCopy={wishlist?.copy}
                />
              ),
            })}
        status={pending ? "adding" : status}
        reviewsHref={`#${ids.reviews}`}
        formId={ids.form}
        optionsId={ids.options}
        buttonId={ids.button}
        titleId={ids.title}
      />
      <MobileStickyATC
        {...stickyFor(product, current)}
        copy={copy.sticky}
        locale={locale}
        watch={ids.button}
        formId={ids.form}
        optionsHref={`#${ids.options}`}
      />
    </div>
  );
}
