import type { Messages } from "@shopblok/i18n";
import type { PromoCodeError } from "@shopblok/ui/molecules/promo-code-field";
import { CartTemplate, cartCopy, type CartError } from "@shopblok/ui/templates/cart";
import type { Metadata } from "next";
import { getMessages } from "next-intl/server";
import {
  applyPromoFromCart,
  removeLineFromCart,
  removePromoFromCart,
  updateLineFromCart,
} from "../../../../lib/actions/checkout";
import { MAX_LINE_QUANTITY } from "../../../../lib/actions/cart-handlers";
import { TrackOnView } from "../../../../lib/analytics/track-on-view";
import { emptyCart, promoErrorOf } from "../../../../lib/cart-view";
import { readCheckoutCart } from "../../../../lib/checkout-cart";
import { ExpressCheckoutIsland } from "../../../../components/checkout/stripe/express";
import { expressLineItemsFor } from "../../../../components/checkout/stripe/stripe-options";
import { HeldCart } from "../../../../components/checkout/held-cart";
import { getCurrentMarket } from "../../../../lib/current-market";
import { readFlash, type Flash } from "../../../../lib/flash";
import { getMarketContext } from "../../../../lib/market-context";
import { listShippingOptions } from "../../../../lib/medusa/fulfillment";
import {
  listPaymentProviders,
  paysWithStripe,
  stripePublishableKey,
} from "../../../../lib/medusa/payment";
import { pathInHost } from "../../../../lib/safe-redirect";
import { SHELL_PREFETCH } from "../../../../lib/site";
import { getShellData } from "../../../../components/shell/shell-data";
import { fitsExpressCheckout, toExpressRates } from "../../../../lib/view-models/checkout";

// D65 (T52): the cart page. Dynamic and blocking (`instant = false`, no `Suspense`): the cart is
// the visitor's, read from the cookie (`readCheckoutCart`, `"use cache: private"`), and it is in
// the HTML, which a browser without scripts needs (a streamed hole is swapped in by a script).
// Every change is a form posting to a server action bound to the market, which redirects back
// here (`lib/actions/forms.ts`); a failure comes back as a flash under `?f=`. `noindex`.

export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const messages = await getMessages();
  return { title: messages.templates.cart.title, robots: { index: false, follow: false } };
}

function CartFallback({ messages }: { messages: Messages }) {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-6 px-4 py-8 md:px-6 md:py-12 lg:px-8"
    >
      <h1 className="text-2xl leading-tight font-semibold md:text-3xl">
        {messages.templates.cart.title}
      </h1>
    </main>
  );
}

const CART_ERRORS = new Set<CartError>([
  "not-found",
  "rejected",
  "unavailable",
  "invalid",
  "too-many",
]);

/** A failed change's words: a promotion code's beside its field, any other at the top. */
function errorsOf(flash: Flash | null): {
  error?: CartError;
  errorRetryAfter?: number;
  promoError?: PromoCodeError;
  promoCode: string;
} {
  if (flash === null) return { promoCode: "" };
  const code = flash.values?.code;
  if (code !== undefined) return { promoError: promoErrorOf(flash.form), promoCode: code };
  if (flash.errors?.quantity !== undefined) return { error: "invalid", promoCode: "" };
  const form = flash.form as CartError | undefined;
  const error = form !== undefined && CART_ERRORS.has(form) ? form : "rejected";
  return {
    error,
    ...(error === "too-many" ? { errorRetryAfter: flash.retryAfter ?? 60 } : {}),
    promoCode: "",
  };
}

export default async function CartPage({ searchParams }: Props) {
  const [market, messages, params, { templates }] = await Promise.all([
    getCurrentMarket(),
    getMessages(),
    searchParams,
    getShellData(),
  ]);
  const context = await getMarketContext(market.key);
  if (context === null) return <CartFallback messages={messages} />;
  const read = await readCheckoutCart(market.key);
  const cartHref = context.url("/cart");
  const key = typeof params.f === "string" ? params.f : undefined;
  const flash = await readFlash(cartHref, key);
  const { error, errorRetryAfter, promoError, promoCode } = errorsOf(flash);
  // M7 D144 (T109): a customer's cart this visitor is not signed in as: sign-in, not its lines.
  if (read !== null && read.cart === null && read.held === true)
    return (
      <HeldCart
        words={messages.templates.checkout.held}
        signInHref={`${context.url("/login")}?next=${encodeURIComponent(pathInHost(cartHref))}`}
      />
    );
  const cart = read?.view ?? emptyCart(context);
  const cartDto = read?.cart ?? null;
  let expressSlot: React.ReactNode;
  if (
    templates.cartExpress &&
    cartDto !== null &&
    cartDto.lines.length > 0 &&
    // H14: not for a cart still in another region's currency.
    fitsExpressCheckout(cartDto, context.region)
  ) {
    const publishableKey = stripePublishableKey();
    const providers = publishableKey === null ? [] : await listPaymentProviders(context.region.id);
    if (publishableKey !== null && paysWithStripe(providers, cartDto.total.amount)) {
      const rates = toExpressRates(
        await listShippingOptions(cartDto.id, cartDto.currencyCode, market.medusaLocale),
        cartDto.shippingMethod?.optionId,
      );
      const extras: { name: string; amount: number }[] = [];
      if (cartDto.shippingMethod !== null && (cartDto.shippingTotal?.amount ?? 0) > 0) {
        extras.push({
          name: cartDto.shippingMethod.name,
          amount: cartDto.shippingTotal!.amount,
        });
      }
      if (cartDto.taxTotal.amount > 0) {
        extras.push({
          name: messages.molecules.orderSummaryRow.tax,
          amount: cartDto.taxTotal.amount,
        });
      }
      const lineItems = expressLineItemsFor(
        cart.lines.map((line) => ({
          name: line.quantity > 1 ? `${line.title} × ${line.quantity}` : line.title,
          amount: line.total.amount,
        })),
        cartDto.currencyCode,
        cartDto.total.amount,
        extras,
      );
      expressSlot = (
        <ExpressCheckoutIsland
          placement="cart"
          market={market.key}
          publishableKey={publishableKey}
          locale={market.htmlLang}
          currency={cartDto.currencyCode}
          amount={cartDto.total.amount}
          countries={[...context.region.countries]}
          rates={rates}
          {...(lineItems === undefined ? {} : { lineItems })}
          words={{
            title: messages.organisms.expressCheckout.title,
            address: messages.organisms.expressCheckout.errors.address,
            changed: messages.organisms.expressCheckout.errors.changed,
            failed: messages.organisms.expressCheckout.errors.failed,
            tooMany: messages.organisms.expressCheckout.errors.tooMany,
          }}
        />
      );
    }
  }
  return (
    <>
      {/* D124: `cart_viewed`, sent only with a PostHog key and the visitor's consent. */}
      <TrackOnView
        event="cart_viewed"
        properties={{
          source: "page",
          items: cart.itemCount,
          total: cart.total.amount,
          currency: cart.currencyCode,
        }}
      />
      <CartTemplate
        variant={templates.cart}
        cart={cart}
        promoCode={promoCode}
        checkoutHref={context.url("/checkout")}
        continueHref={context.url("/store")}
        copy={cartCopy(messages)}
        locale={market.htmlLang}
        updateAction={updateLineFromCart.bind(null, market.key)}
        removeAction={removeLineFromCart.bind(null, market.key)}
        applyCodeAction={applyPromoFromCart.bind(null, market.key)}
        removeCodeAction={removePromoFromCart.bind(null, market.key)}
        {...(error === undefined ? {} : { error })}
        {...(errorRetryAfter === undefined ? {} : { errorRetryAfter })}
        {...(promoError === undefined ? {} : { promoError })}
        {...(expressSlot === undefined ? {} : { slots: { express: expressSlot } })}
        maxQuantity={MAX_LINE_QUANTITY}
        prefetch={SHELL_PREFETCH}
      />
    </>
  );
}
