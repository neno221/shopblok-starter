"use client";

import { formatMessage } from "@shopblok/i18n/format";
import { useEffect, useId, useRef, useState } from "react";
import {
  expressAddress,
  expressCancel,
  expressConfirm,
  expressRate,
  expressRestore,
  expressStart,
  expressTotal,
} from "../../../lib/actions/checkout";
import { paymentReturnUrl } from "./payment-return-url";
import type { ExpressRate } from "../../../lib/view-models/checkout";
import type { ExpressPrepared, MountedExpress } from "./stripe-client";
import { expressLineItemsFor, type ExpressLineItem } from "./stripe-options";

// Ours (M6 T102, M8 T121, D120, D166). Stripe's Express Checkout Element in the checkout's rail,
// the cart page's summary, or the product page's buy box. Hidden until Stripe reports at least one
// available wallet (`data-express="shown"`). Loads `stripe-client.ts` after hydration via `import()`.

export type ExpressPlacement = "checkout" | "cart" | "buy-box";

export type ExpressCheckoutIslandProps = {
  placement?: ExpressPlacement;
  /** The market's key, which the actions and the return route take. */
  market: string;
  publishableKey: string;
  /** The market's `<html lang>`: Stripe speaks it, or English. */
  locale: string;
  currency: string;
  /** The cart's or product's total, in the main unit. */
  amount: number;
  /** The region's countries (lower case), the only ones a wallet may ship to. */
  countries: string[];
  /** Shipping options before the wallet has an address (omitted on PDP until address change). */
  rates?: ExpressRate[];
  /** Line items for synchronous `click` resolution. */
  lineItems?: ExpressLineItem[];
  /** Single-item label used on PDP to build `lineItems` lazily inside this island. */
  lineTitle?: string;
  /** Product page buy-now context: handle for failure redirect, chosen variant and quantity. */
  buyNow?: {
    productHandle: string;
    variantId: string;
    quantity: number;
  };
  /** The box's words for labels and payment failures. */
  words: {
    title?: string;
    address: string;
    changed: string;
    failed: string;
    tooMany?: string;
  };
};

type State = "hidden" | "shown";

/**
 * The refused fields that are the wallet's shipping address (its name among them): the wallet is
 * told the address is the problem. Any other (the e-mail, the token) is a payment that failed.
 */
const ADDRESS_FIELDS = new Set([
  "name",
  "firstName",
  "lastName",
  "phone",
  "countryCode",
  "address1",
  "address2",
  "city",
  "province",
  "postalCode",
]);

function resolvedLineItems(
  props: Pick<ExpressCheckoutIslandProps, "lineItems" | "lineTitle" | "amount" | "currency">,
): ExpressLineItem[] | undefined {
  if (props.lineItems !== undefined) return props.lineItems;
  if (props.lineTitle === undefined) return undefined;
  return expressLineItemsFor(
    [{ name: props.lineTitle, amount: props.amount }],
    props.currency,
    props.amount,
  );
}

export function ExpressCheckoutIsland(props: ExpressCheckoutIslandProps) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("hidden");
  // The wallets the Element draws, by Stripe's names: the spec reads which show (SETUP's record).
  const [methods, setMethods] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef<MountedExpress | null>(null);
  const latest = useRef(props);
  const placement = props.placement ?? "checkout";
  const titleId = useId();
  const hasTitle = placement !== "checkout" && Boolean(props.words.title);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    const initial = latest.current;
    const market = initial.market;
    const kind = initial.placement ?? "checkout";
    const source = kind === "buy-box" ? "express" : "visitor";
    const expressHandle = kind === "buy-box" ? initial.buyNow?.productHandle : undefined;
    let gone = false;
    let buyNowStarted = false;

    const initialLineItems = resolvedLineItems(initial);
    void import("./stripe-client")
      .then(({ mountExpressCheckout }) =>
        mountExpressCheckout({
          publishableKey: initial.publishableKey,
          locale: initial.locale,
          currency: initial.currency,
          amount: initial.amount,
          host: element,
          countries: initial.countries,
          ...(initial.rates === undefined ? {} : { rates: initial.rates }),
          ...(initialLineItems === undefined ? {} : { lineItems: initialLineItems }),
          returnUrl: paymentReturnUrl(market, undefined, expressHandle),
          onShown: (shown) => {
            if (gone) return;
            setMethods(shown.join(" "));
            if (shown.length > 0) setState("shown");
            else mountedRef.current?.destroy();
          },
          onAddress: async (address, fresh) => {
            setError(null);
            if (fresh) buyNowStarted = false;
            if (kind === "buy-box" && !buyNowStarted) {
              const buyNow = latest.current.buyNow;
              if (buyNow === undefined) return null;
              const answer = await expressStart({
                market,
                variantId: buyNow.variantId,
                quantity: buyNow.quantity,
                ...address,
              });
              if (!answer.ok) {
                if (answer.form === "too-many" && latest.current.words.tooMany) {
                  const minutes = Math.max(1, Math.ceil((answer.retryAfter ?? 60) / 60));
                  setError(
                    formatMessage(latest.current.words.tooMany, { minutes }, latest.current.locale),
                  );
                }
                return null;
              }
              buyNowStarted = true;
              return { rates: answer.data.rates, total: answer.data.total };
            }
            const answer = await expressAddress({ market, source, fresh, ...address });
            return answer.ok ? { rates: answer.data.rates, total: answer.data.total } : null;
          },
          onRate: async (id) => {
            const answer = await expressRate({ market, source, shippingOption: id });
            return answer.ok ? { total: answer.data.total } : null;
          },
          onPay: async ({ address, token, ...payment }): Promise<ExpressPrepared> => {
            setError(null);
            const answer = await expressConfirm({
              market,
              source,
              ...payment,
              ...address,
              confirmationToken: token,
            });
            if (answer.ok) return answer.data;
            if (answer.reason === "changed") return { error: "changed" };
            const fields = Object.keys(answer.errors);
            return {
              error: fields.some((field) => ADDRESS_FIELDS.has(field)) ? "address" : "failed",
            };
          },
          onTotal: async () => {
            const answer = await expressTotal(market, source);
            return answer.ok ? answer.data.total : null;
          },
          onCancel: async () => {
            setError(null);
            buyNowStarted = false;
            if (kind === "buy-box") {
              await expressCancel(market);
              return latest.current.amount;
            }
            const answer = await expressRestore(market);
            return answer.ok ? answer.data.total : null;
          },
          onConfirmed: ({ intentId, clientSecret, error: confirmError }) => {
            // Paid or refused, the return route says which, from Stripe's own answer (D117).
            window.location.assign(
              paymentReturnUrl(
                market,
                { id: intentId, secret: clientSecret, reason: confirmError },
                latest.current.buyNow?.productHandle,
              ),
            );
          },
          onFailed: (failureKind) => {
            if (!gone) setError(latest.current.words[failureKind]);
          },
        }),
      )
      .then((made) => {
        if (gone) made.destroy();
        else {
          mountedRef.current = made;
          const current = latest.current;
          const currentLineItems = resolvedLineItems(current);
          if (current.amount !== initial.amount || currentLineItems !== initialLineItems) {
            made.update({
              amount: current.amount,
              ...(currentLineItems === undefined ? {} : { lineItems: currentLineItems }),
            });
          }
        }
      })
      .catch(() => {
        // Stripe.js did not load: the wrapper stays hidden and the form below is the way to pay.
      });

    return () => {
      gone = true;
      mountedRef.current?.destroy();
      mountedRef.current = null;
    };
  }, []);

  const currentLineItems = resolvedLineItems(props);
  useEffect(() => {
    mountedRef.current?.update({
      amount: props.amount,
      ...(currentLineItems === undefined ? {} : { lineItems: currentLineItems }),
    });
  }, [props.amount, currentLineItems]);

  return (
    <div
      data-slot="express-checkout"
      data-placement={placement}
      data-express={state}
      data-methods={methods}
      role={hasTitle ? "group" : undefined}
      aria-labelledby={hasTitle ? titleId : undefined}
      className="flex min-w-0 flex-col gap-2"
    >
      {hasTitle ? (
        <p
          id={titleId}
          data-slot="express-checkout-title"
          className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere"
        >
          {props.words.title}
        </p>
      ) : null}
      <div ref={host} className="min-h-11 min-w-0" />
      <p
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-destructive empty:hidden"
      >
        {error}
      </p>
    </div>
  );
}
