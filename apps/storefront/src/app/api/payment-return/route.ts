import { leaveFlash } from "../../../lib/flash";
import { getMarketContext } from "../../../lib/market-context";
import { mailTarget } from "../../../lib/markets";
import {
  completeCart,
  readCartPayment,
  type CartPayment,
  type CartSource,
  type CompletedCart,
} from "../../../lib/medusa/cart";
import { getExpressCartId, removeExpressCartId, setReceipt } from "../../../lib/medusa/cookies";
import { STRIPE_PAYMENT_PROVIDER, stripePublishableKey } from "../../../lib/medusa/payment";
import { MedusaRequestError } from "../../../lib/medusa/sdk";
import { PAID_STATUSES, readIntent, secretFits } from "../../../lib/stripe/intent";

// D65, M6 D117 (T100), M8 D166 (T121): where Stripe's payment return lands, whether Stripe sent
// the shopper away (Revolut Pay, 3-D Secure) or an express/review island navigates here itself:
// `?market=<key>&payment_intent=pi_…&payment_intent_client_secret=…` (with `&express=<handle>` for
// PDP buy now). Only the cart whose payment session holds the intent is completed — the express
// cart when `_shopblok_express_cart` or `express=<handle>` applies, else the visitor's own cart,
// leaving the visitor's cart untouched on a PDP buy now. Failed PDP buy-now returns redirect back
// to `/products/<handle>?express=declined|unpaid|rejected` with the express cookie cleared.
// Every answer is a 303 a browser without scripts follows, never cached.

const NO_STORE = { "cache-control": "private, no-store" };
const HANDLE_SLUG = /^[a-z0-9][a-z0-9_-]{0,199}$/i;

type ExpressFailureCode = "declined" | "unpaid" | "rejected";

const see = (location: string) =>
  new Response(null, { status: 303, headers: { location, ...NO_STORE } });

export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const context = await getMarketContext(query.get("market") ?? "");
  const key = stripePublishableKey();
  if (context === null || key === null)
    return new Response(null, { status: 404, headers: NO_STORE });
  const rawExpress = query.get("express");
  const expressHandle =
    rawExpress === null || rawExpress === ""
      ? null
      : HANDLE_SLUG.test(rawExpress)
        ? rawExpress
        : undefined;
  if (expressHandle === undefined) return new Response(null, { status: 400, headers: NO_STORE });

  const delivery = context.url("/checkout/delivery");
  const expressFail = async (code: ExpressFailureCode) => {
    await removeExpressCartId();
    return see(context.url(`/products/${encodeURIComponent(expressHandle!)}?express=${code}`));
  };
  const refused = async (errors: Record<string, string>, values?: Record<string, string>) => {
    if (expressHandle !== null)
      return expressFail(errors.paymentMethod === "declined" ? "declined" : "unpaid");
    const flash = await leaveFlash(delivery, { errors, ...(values ? { values } : {}) });
    return see(`${delivery}?f=${flash}#main-payment-error`);
  };
  // M9 LOG-05: turn Medusa transport or rejection errors into clean 303 redirects rather than raw
  // 500s so shoppers always land back on the storefront with a clear error banner.
  const medusaFailed = async (error: MedusaRequestError, failurePath: string) => {
    if (expressHandle !== null) return expressFail("rejected");
    // Bug audit 2026-12-19, M12: a rate limit is said as one, with its wait.
    const flash = await leaveFlash(
      failurePath,
      error.status === 429
        ? { form: "too-many", errors: {}, retryAfter: error.retryAfter ?? 60 }
        : { form: error.kind === "unreachable" ? "unavailable" : "rejected", errors: {} },
    );
    return see(`${failurePath}?f=${flash}`);
  };

  const intent = query.get("payment_intent") ?? "";
  const secret = query.get("payment_intent_client_secret") ?? "";
  if (!secretFits(intent, secret)) return refused({ paymentMethod: "unpaid" });

  let source: CartSource = "visitor";
  let payment: CartPayment | null = null;
  try {
    if (expressHandle !== null) {
      source = "express";
      payment = await readCartPayment(STRIPE_PAYMENT_PROVIDER, "express");
    } else if ((await getExpressCartId()) !== undefined) {
      const expressPayment = await readCartPayment(STRIPE_PAYMENT_PROVIDER, "express");
      if (expressPayment?.intentId === intent) {
        source = "express";
        payment = expressPayment;
      } else {
        payment = await readCartPayment(STRIPE_PAYMENT_PROVIDER, "visitor");
      }
    } else {
      payment = await readCartPayment(STRIPE_PAYMENT_PROVIDER, "visitor");
    }
  } catch (error) {
    if (error instanceof MedusaRequestError) return medusaFailed(error, delivery);
    throw error;
  }

  // No cart (the cookie is gone: placed in another tab): for PDP buy-now go back to the product
  // page, never to `/cart` or `/checkout/*`.
  if (payment === null)
    return expressHandle !== null ? expressFail("unpaid") : see(context.url("/cart"));
  // Another cart's intent, or one this cart no longer has: nothing of this cart is paid.
  if (payment.intentId !== intent) return refused({ paymentMethod: "unpaid" });

  const state = await readIntent(key, intent, secret, context.market.htmlLang);
  const target = { ...mailTarget(context.market, context.map), key: context.market.key };
  const complete = async (
    failurePath: string,
    onCart: () => Promise<Response>,
  ): Promise<Response> => {
    let answer: CompletedCart;
    try {
      answer = await completeCart(context.market.medusaLocale, target, source);
    } catch (error) {
      if (error instanceof MedusaRequestError) return medusaFailed(error, failurePath);
      throw error;
    }
    if (answer.kind === "cart") return onCart();
    await setReceipt(answer.orderId);
    return see(context.url(`/order/${encodeURIComponent(answer.orderId)}/confirmed`));
  };

  // Stripe could not be read (unreachable, a timeout, a 5xx): Medusa reads the intent itself with the
  // secret key when it completes, and refuses one that is not paid, so a paid shopper is not told
  // otherwise while the webhook places the order (PR 140's review, item 6).
  if (state === null) {
    return complete(delivery, () => refused({ paymentMethod: "unpaid" }));
  }
  if (!PAID_STATUSES.has(state.status)) {
    // Stripe's API says why in English; Stripe.js said it in the market's language, and the island
    // passes that on (`reason`), shown only for an attempt Stripe says failed.
    const said = (query.get("reason") ?? "").trim().slice(0, 200);
    const reason = state.reason ? said || state.reason : null;
    return reason
      ? refused({ paymentMethod: "declined" }, { paymentReason: reason })
      : refused({ paymentMethod: "unpaid" });
  }

  const review = context.url("/checkout/review");
  return complete(review, async () => {
    if (expressHandle !== null) return expressFail("rejected");
    const flash = await leaveFlash(review, { form: "rejected", errors: {} });
    return see(`${review}?f=${flash}`);
  });
}
