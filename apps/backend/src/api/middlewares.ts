import {
  authenticate,
  configureStoreSearch,
  type AuthenticatedMedusaRequest,
  defineMiddlewares,
  errorHandler,
  validateAndTransformBody,
  validateAndTransformQuery,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { createHash } from "node:crypto";

import { guardOrderRead, paymentSessionFilter } from "../lib/payment-session-filter";
import { processLimiter } from "../lib/rate-limit/limiter";
import { authRateLimit, bodyStringFrom, paramFrom, rateLimit } from "../lib/rate-limit/middleware";
import { reportRequestError } from "../lib/sentry";
import { securityHeaders } from "./security-headers";
import { confirmVerificationAgain } from "./auth/verification-again";
import { StoreCreateCustomerReturn, StoreRequestOrderClaim } from "./store/customers/me/validators";
import { StoreAddWishlistItem, StoreMergeWishlist } from "./store/customers/me/wishlist/validators";
import { requireVerifiedCustomer } from "./store/customers/verified";
import { StorePaymentToken } from "./store/carts/[id]/payment-token/route";
import { StorePreviewOrderTransfer } from "./store/orders/[id]/transfer/preview/route";
import { guardPaymentSession } from "./store/payment-sessions/guard";
import { localizeStoreSearch } from "./store/search/locale";
import {
  StoreCreateReview,
  StoreGetOwnReview,
  StoreGetRatings,
  StoreListFeaturedReviews,
  StoreListProductReviews,
  storeProductReviewsQueryConfig,
} from "./store/reviews/validators";
import {
  AdminBatchModerateReviews,
  AdminListReviews,
  AdminModerateReview,
  adminReviewsQueryConfig,
} from "./admin/reviews/validators";

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
// `localizeStoreSearch` then gives the index the request's locale, checked
// against the store's (D63).
//
// M6 D125 (T96): Medusa's own error handler answers every error; before it, a 5xx goes to Sentry
// when `SENTRY_DSN` is set (`lib/sentry.ts`; without it nothing is sent).
const medusaErrorHandler = errorHandler();

// M7 D142 (T108): the limiter (and its Redis connection) is made as the routes load, so it is
// connected before the first request (the review of PR 153).
processLimiter();

export default defineMiddlewares({
  // Express 5's `ErrorRequestHandler` returns `unknown` (Medusa 2.23); Medusa's handler answers
  // synchronously, so nothing is returned.
  errorHandler: (error, req, res, next) => {
    reportRequestError(error, req);
    medusaErrorHandler(error, req, res, next);
  },
  routes: [
    // M7 D137 (T106): no `X-Powered-By`, and `nosniff`, on every answer (`./security-headers.ts`).
    // `/*` is Medusa's wildcard, which it turns into Express 5's `/{*splat}`.
    {
      matcher: "/*",
      middlewares: [securityHeaders],
    },
    // M7 D142 (T108): the rate limits (`lib/rate-limit/rules.ts` has the numbers), before the routes
    // they guard. The customer's five auth routes (SETUP T44's list), Medusa Admin's sign-in,
    // register and reset, cart completion per cart, and the rest of `/store/*`. Each keys on the address the
    // storefront signed (`x-shopblok-client`), or on the caller's own; an e-mail is hashed first.
    // The sign-ins, the registers and the resets sit on Medusa's own parameterised paths
    // and pick their rule from the decoded `actor_type` (`authRateLimit`), so a percent-encoded path
    // such as `/auth/customer/%65mailpass` is counted too (the review of PR 153).
    {
      // Medusa signs in on GET too, with a JSON body; Express's GET also matches HEAD.
      method: ["GET", "POST"],
      matcher: "/auth/:actor_type/:auth_provider",
      middlewares: [authRateLimit("login")],
    },
    {
      method: ["POST"],
      matcher: "/auth/:actor_type/:auth_provider/register",
      middlewares: [authRateLimit("register")],
    },
    {
      method: ["POST"],
      matcher: "/auth/:actor_type/:auth_provider/reset-password",
      middlewares: [authRateLimit("reset")],
    },
    // RegExp runs ahead of Medusa's single-use `validateToken()` on `/update` (`SEC-13`).
    {
      method: ["POST"],
      matcher: /^\/auth\/[^/]+\/[^/]+\/update\/?$/i,
      middlewares: [rateLimit("password-update", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/verification/request",
      middlewares: [rateLimit("verification-request", verificationSubject)],
    },
    // M7 D146 (T109): every route of Medusa's two-factor sign-in that checks a code (a challenge at
    // sign-in, with a TOTP or a recovery code; the enrolment's first code; the code that turns a
    // factor off) shares `admin-code-check`, 5 per 15 minutes per auth identity, whatever the
    // address: a sixth code is refused even when it is right. Medusa authenticates these routes
    // before the project's middlewares, so the identity is known here (`mfaSubject`).
    {
      method: ["POST"],
      matcher: "/auth/mfa/challenges",
      middlewares: [rateLimit("mfa-challenge", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/mfa/factors",
      middlewares: [rateLimit("mfa-factor", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/mfa/recovery-codes",
      middlewares: [rateLimit("mfa-factor", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/mfa/challenges/:id/verify",
      middlewares: [rateLimit("admin-code-check", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/mfa/factors/:id/verify",
      middlewares: [rateLimit("admin-code-check", mfaSubject)],
    },
    {
      method: ["DELETE"],
      matcher: "/auth/mfa/factors/:id",
      middlewares: [rateLimit("admin-code-check", mfaSubject)],
    },
    {
      method: ["POST"],
      matcher: "/auth/verification/confirm",
      middlewares: [rateLimit("verification-confirm", bodyStringFrom("code"))],
    },
    {
      method: ["POST"],
      matcher: "/store/carts/:id/complete",
      middlewares: [rateLimit("cart-complete", paramFrom("id"))],
    },
    {
      matcher: "/store/*",
      middlewares: [rateLimit("store")],
    },
    // M7 D144 (T109): a cart's payment secrets only for its owner, and a customer's cart changed
    // only by that customer (`lib/payment-session-filter.ts`), on every store route.
    {
      matcher: "/store/*",
      middlewares: [paymentSessionFilter],
    },
    // M9 (SEC-03): registered-account orders require the owning customer's session, and guest
    // orders require a storefront-signed request when `STOREFRONT_SIGNING_SECRET` is configured.
    {
      method: ["GET"],
      matcher: "/store/orders/:id",
      middlewares: [guardOrderRead],
    },
    {
      method: ["GET"],
      matcher: "/store/orders/:id/payment-preview",
      middlewares: [guardOrderRead],
    },
    {
      method: ["POST"],
      matcher: "/store/orders/:id/transfer/preview",
      middlewares: [validateAndTransformBody(StorePreviewOrderTransfer)],
    },
    {
      method: ["POST"],
      matcher: "/store/search",
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
        localizeStoreSearch,
      ],
    },
    // Required e-mail verification (D64): no account for an unverified e-mail.
    {
      method: ["POST"],
      matcher: "/store/customers",
      middlewares: [requireVerifiedCustomer],
    },
    // W5: a verification link opened twice answers as it did the first time.
    {
      method: ["POST"],
      matcher: "/auth/verification/confirm",
      middlewares: [confirmVerificationAgain],
    },
    // T53: a signed-in customer's claim of a guest order and return from their own order.
    // `/store/customers/me*` is authenticated by Medusa's own middleware.
    {
      method: ["POST"],
      matcher: "/store/customers/me/order-transfers",
      middlewares: [validateAndTransformBody(StoreRequestOrderClaim)],
    },
    {
      method: ["POST"],
      matcher: "/store/customers/me/returns",
      middlewares: [validateAndTransformBody(StoreCreateCustomerReturn)],
    },
    // M8 D159, D170 (T120): product & featured reviews, batched ratings, and buyer-only writes.
    {
      method: ["GET"],
      matcher: "/store/products/:id/reviews",
      middlewares: [
        validateAndTransformQuery(StoreListProductReviews, storeProductReviewsQueryConfig),
      ],
    },
    {
      method: ["GET"],
      matcher: "/store/reviews/ratings",
      middlewares: [validateAndTransformQuery(StoreGetRatings, {})],
    },
    {
      method: ["GET"],
      matcher: "/store/reviews",
      middlewares: [validateAndTransformQuery(StoreListFeaturedReviews, {})],
    },
    {
      method: ["GET"],
      matcher: "/store/customers/me/reviews",
      middlewares: [validateAndTransformQuery(StoreGetOwnReview, {})],
    },
    {
      method: ["POST"],
      matcher: "/store/customers/me/reviews",
      middlewares: [
        rateLimit("review-write", customerSubject),
        validateAndTransformBody(StoreCreateReview),
      ],
    },
    {
      method: ["DELETE"],
      matcher: "/store/customers/me/reviews/:id",
      middlewares: [rateLimit("review-delete", customerSubject)],
    },
    // M8 D164, D170 (T125): customer-scoped wishlist writes and guest merge.
    {
      method: ["POST"],
      matcher: "/store/customers/me/wishlist/items",
      middlewares: [
        rateLimit("wishlist-write", customerSubject),
        validateAndTransformBody(StoreAddWishlistItem),
      ],
    },
    {
      method: ["DELETE"],
      matcher: "/store/customers/me/wishlist/items/:product_id",
      middlewares: [rateLimit("wishlist-write", customerSubject)],
    },
    {
      method: ["POST"],
      matcher: "/store/customers/me/wishlist/merge",
      middlewares: [
        rateLimit("wishlist-merge", customerSubject),
        validateAndTransformBody(StoreMergeWishlist),
      ],
    },
    {
      method: ["GET"],
      matcher: "/admin/reviews",
      middlewares: [validateAndTransformQuery(AdminListReviews, adminReviewsQueryConfig)],
    },
    {
      method: ["POST"],
      matcher: "/admin/reviews/batch",
      middlewares: [validateAndTransformBody(AdminBatchModerateReviews)],
    },
    {
      method: ["POST"],
      matcher: "/admin/reviews/:id",
      middlewares: [validateAndTransformBody(AdminModerateReview)],
    },
    // T60 (D75): Settings → Payload's bulk sync. Medusa's own `/admin` middleware also takes a
    // secret API key; this one asks again for an admin's session or token only.
    {
      matcher: "/admin/payload/sync",
      middlewares: [authenticate("user", ["session", "bearer"])],
    },
    // M6 D117 (T100): "Pay later" only for a zero total while Stripe is on, and only the session
    // `data` the shop sends (`store/payment-sessions/guard.ts`).
    {
      method: ["POST"],
      matcher: "/store/payment-collections/:id/payment-sessions",
      middlewares: [guardPaymentSession],
    },
    {
      method: ["POST"],
      matcher: "/store/carts/:id/payment-token",
      middlewares: [validateAndTransformBody(StorePaymentToken)],
    },
    // Medusa's own return route answers anyone who has an order's id (SPEC §11.1); returns go
    // through `/store/customers/me/returns`, which checks the order is the customer's.
    {
      method: ["POST"],
      matcher: "/store/returns",
      middlewares: [
        closedRoute("Returns are requested from the account: POST /store/customers/me/returns."),
      ],
    },
    // M9 (SEC-02): Medusa's own transfer request accepts any order_id without email-match or
    // guest-only checks; claims go through `/store/customers/me/order-transfers` instead.
    {
      method: ["POST"],
      matcher: "/store/orders/:id/transfer/request",
      middlewares: [
        closedRoute(
          "Order transfers are requested from the account: POST /store/customers/me/order-transfers.",
        ),
      ],
    },
  ],
});

/**
 * Whose verification is asked for (`SEC-04`): always the caller's own auth identity (never
 * unverified `body.entity_id`, which would let one caller lock out another account's bucket), else
 * a hash of the `Authorization` header.
 */
function verificationSubject(req: MedusaRequest): string | undefined {
  return mfaSubject(req);
}

/**
 * Whose code is checked: the auth identity Medusa read from the session or token (the challenge's
 * restricted token after the password, or the signed-in user's), else a hash of the
 * `Authorization` header (Medusa answers 401 to a call with neither before this runs).
 */
function mfaSubject(req: MedusaRequest): string | undefined {
  const identity = (req as AuthenticatedMedusaRequest).auth_context?.auth_identity_id;
  if (typeof identity === "string" && identity !== "") return identity;
  const authorization = req.headers.authorization;
  if (typeof authorization !== "string") return undefined;
  const trimmed = authorization.trim();
  if (trimmed === "") return undefined;
  const match = /(\S+)\s+(\S+)/.exec(authorization);
  const subject = match !== null && match[1]!.toLowerCase() === "bearer" ? match[2]! : trimmed;
  return createHash("sha256").update(subject).digest("hex");
}

function customerSubject(req: MedusaRequest): string | undefined {
  const context = (req as AuthenticatedMedusaRequest).auth_context;
  return context?.actor_type === "customer" &&
    typeof context.actor_id === "string" &&
    context.actor_id !== ""
    ? context.actor_id
    : undefined;
}

function closedRoute(message: string) {
  return function closed(_req: MedusaRequest, _res: MedusaResponse, _next: MedusaNextFunction) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message);
  };
}
