import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  CONSENT_COOKIE,
  COOKIE,
  SIGNED_UP_COOKIE,
  VISITOR_CHANGED_COOKIE,
  type CookieName,
} from "../cookie-names";
import { env, isProduction } from "../env";
import { parseConsent } from "../visitor/consent-cookie";

export { COOKIE };

// The visitor's cookies (D60, SPEC §8.2): the four the storefront sets, each with its attributes in
// one place. They are httpOnly, so the browser never reads them: a catalog page learns the cart's
// count from `/next/visitor`, which reads them here. Only the data layer, the actions and the route
// handlers import this file. Reading works anywhere on the server; setting and clearing work in a
// server action or a route handler only (Next's `cookies.md`), which is where they are called.

const DAY = 60 * 60 * 24;

export type CookieAttributes = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax" | "strict";
  path: "/";
  maxAge: number;
};

/**
 * Each cookie's attributes. `lax` for the JWT and the cart: a shopper coming back from a payment
 * page or an e-mail link arrives by a cross-site navigation, on which a `strict` cookie is not sent
 * (dtc-starter's note). The registration waiting for its verification is `strict`: it holds no
 * secret, but nothing outside the shop needs it. `secure` outside development only, as `next dev`
 * serves plain http on localhost.
 */
export function cookieAttributes(name: CookieName): CookieAttributes {
  const secure = isProduction();
  switch (name) {
    case COOKIE.jwt:
    case COOKIE.cartId:
      return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 7 * DAY };
    case COOKIE.expressCartId:
      return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 * 60 };
    case COOKIE.pendingCustomer:
      return { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: DAY };
    case COOKIE.market:
      return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 365 * DAY };
    case COOKIE.receipt:
      return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 7 * DAY };
    case COOKIE.flash:
      return { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 60 };
  }
}

async function read(name: CookieName): Promise<string | undefined> {
  const value = (await cookies()).get(name)?.value;
  return value === undefined || value === "" ? undefined : value;
}

async function write(name: CookieName, value: string): Promise<void> {
  (await cookies()).set(name, value, cookieAttributes(name));
}

async function clear(name: CookieName): Promise<void> {
  (await cookies()).set(name, "", { ...cookieAttributes(name), maxAge: 0 });
}

/** The signed-in customer's token, or `undefined`. */
export const getAuthToken = () => read(COOKIE.jwt);
export const setAuthToken = (token: string) => write(COOKIE.jwt, token);
export const removeAuthToken = () => clear(COOKIE.jwt);

/**
 * The `authorization` header for a customer's call, or `undefined` when nobody is signed in.
 * dtc-starter returned `{}`, which is truthy, so its `if (!headers) return null` never stopped a
 * call (SPEC §8.2): callers here test the value itself.
 */
export async function getAuthHeaders(): Promise<{ authorization: string } | undefined> {
  const token = await getAuthToken();
  return token === undefined ? undefined : { authorization: `Bearer ${token}` };
}

/** The cart's id. Awaited by every caller (dtc-starter's `setAddresses` forgot to, §8.2). */
export const getCartId = () => read(COOKIE.cartId);
export const setCartId = (id: string) => write(COOKIE.cartId, id);
export const removeCartId = () => clear(COOKIE.cartId);

/** The product page's buy-now express cart id (M8 D166): kept apart from the visitor's cart. */
export const getExpressCartId = () => read(COOKIE.expressCartId);
export const setExpressCartId = (id: string) => write(COOKIE.expressCartId, id);
export const removeExpressCartId = () => clear(COOKIE.expressCartId);

/**
 * What a registration keeps until the e-mail is verified and the customer signs in (T53), and what
 * a login that Medusa answered `verification_required` leaves for the "send a new link" form: the
 * restricted token it gave (it can ask for a verification and nothing else, T44) and when the last
 * link went out (the resend's wait).
 */
export type PendingCustomer = {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  token?: string;
  /** When the last verification link was asked for, in ms since the epoch. */
  sentAt?: number;
};

/**
 * The pending cookie is signed like the receipt (HMAC-SHA256 with PAYLOAD_SECRET): the resend's
 * wait is in it, and a visitor must not be able to write an earlier time (PR 81 review, item 6).
 * Deleting the cookie lifts the wait, so Medusa's side keeps the limit (M7 D142, T108: five
 * requests an hour per e-mail, `verification-request` in the backend's `lib/rate-limit/rules.ts`).
 */
export async function getPendingCustomer(): Promise<PendingCustomer | null> {
  const value = await read(COOKIE.pendingCustomer);
  const body = value === undefined ? undefined : verified("pending", value);
  if (body === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const { email, firstName, lastName, phone, token, sentAt } = parsed as Record<string, unknown>;
    if (typeof email !== "string" || email === "") return null;
    const text = (field: unknown) =>
      typeof field === "string" && field !== "" ? field : undefined;
    return {
      email,
      ...(text(firstName) === undefined ? {} : { firstName: text(firstName) }),
      ...(text(lastName) === undefined ? {} : { lastName: text(lastName) }),
      ...(text(phone) === undefined ? {} : { phone: text(phone) }),
      ...(text(token) === undefined ? {} : { token: text(token) }),
      ...(typeof sentAt === "number" && Number.isFinite(sentAt) ? { sentAt } : {}),
    };
  } catch {
    return null;
  }
}

/** Keeps the registration, signed; nothing without a secret to sign with. */
export async function setPendingCustomer(customer: PendingCustomer): Promise<void> {
  const value = signed("pending", Buffer.from(JSON.stringify(customer)).toString("base64url"));
  if (value === undefined) {
    console.error("[pending] PAYLOAD_SECRET is not set: a registration cannot be kept");
    return;
  }
  await write(COOKIE.pendingCustomer, value);
}
export const removePendingCustomer = () => clear(COOKIE.pendingCustomer);

/** The market the visitor chose themselves (D66), as its key; checked against the map by readers. */
export const getChosenMarket = () => read(COOKIE.market);
export const setChosenMarket = (key: string) => write(COOKIE.market, key);

// The receipt (D65, T52): the order a guest's completed cart answered with, so the confirmation page
// can show it to that browser and to nobody else. The Store API answers any order by id to anyone
// with the publishable key, so the cookie is signed (HMAC-SHA256 with the server's PAYLOAD_SECRET):
// a visitor cannot write another order's id into it.

/** `body.signature` for `purpose` (HMAC-SHA256 with PAYLOAD_SECRET); `undefined` without a secret. */
function signed(purpose: string, body: string): string | undefined {
  const secret = env.PAYLOAD_SECRET?.trim();
  if (!secret) return undefined;
  return `${body}.${createHmac("sha256", secret).update(`${purpose}:${body}`).digest("base64url")}`;
}

/** The body of a value `signed` wrote for `purpose` with this server's secret; `undefined` otherwise. */
function verified(purpose: string, value: string): string | undefined {
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return undefined;
  const expected = signed(purpose, value.slice(0, dot));
  if (expected === undefined) return undefined;
  const given = Buffer.from(value);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted)
    ? value.slice(0, dot)
    : undefined;
}

/** Keeps the order the browser just placed, signed; nothing without a secret to sign with. */
export async function setReceipt(orderId: string): Promise<void> {
  const value = signed("receipt", orderId);
  if (value === undefined) {
    console.error("[receipt] PAYLOAD_SECRET is not set: a guest's receipt cannot be shown");
    return;
  }
  await write(COOKIE.receipt, value);
}

export const removeReceipt = () => clear(COOKIE.receipt);

/** The order the receipt cookie names, when its signature is this server's; `undefined` otherwise. */
export async function getReceiptOrderId(): Promise<string | undefined> {
  const value = await read(COOKIE.receipt);
  return value === undefined ? undefined : verified("receipt", value);
}

/**
 * What a failed form leaves for the page it redirects back to (T52's post-redirect-get): the
 * errors and what was typed, under a key the redirect's URL carries (`?f=`), so a reload shows them
 * again and another visit to the page does not. A minute, `lax` (M9 LOG-10): browsers preserving a
 * cross-site initiator across `/api/payment-return`'s 303 redirect after 3DS/wallet flows still
 * send it so payment refusal banners are not dropped.
 */
export const setFlash = (value: string) => write(COOKIE.flash, value);
export const getFlash = () => read(COOKIE.flash);

// M6 D124 (T97): what this request says about analytics, for the cart's `metadata`. The consent
// cookie is the browser's (`lib/visitor/consent-cookie.ts`), and so is PostHog's own, which holds
// the visitor's distinct id as URL-encoded JSON (`ph_<key>_posthog`, `posthog-js`'s persistence
// with the project's key in its name); only a server read, never a write.

/** The analytics answer of this request: consent, and PostHog's id for the visitor when it has one. */
export type AnalyticsConsent = { consent: boolean; distinctId: string | null };

/**
 * A distinct id as `posthog-js` makes them (a UUID) or as `identify` sets them (a Medusa id). The
 * backend's twin is `apps/backend/src/lib/analytics.ts`.
 */
export const DISTINCT_ID = /^[A-Za-z0-9_.:-]{1,128}$/;

/** PostHog's distinct id in its cookie's value, or `null`. */
export function distinctIdFrom(value: string | undefined): string | null {
  if (value === undefined || value === "") return null;
  try {
    // Next's `cookies()` hands the value decoded already (`@edge-runtime/cookies`); decoding it again
    // breaks on a `%22` in the first URL PostHog keeps in the cookie (`$initial_person_info.u`).
    const parsed: unknown = JSON.parse(value);
    const id =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)["distinct_id"]
        : undefined;
    return typeof id === "string" && DISTINCT_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * The request's analytics consent (the `_shopblok_consent` cookie, D123) and, with it and a PostHog
 * key in the build, the visitor's distinct id. No consent, no id: a refusal or a withdrawal leaves
 * nothing to join an order to.
 */
export async function getAnalyticsConsent(): Promise<AnalyticsConsent> {
  const jar = await cookies();
  const consent = parseConsent(jar.get(CONSENT_COOKIE)?.value)?.choice.analytics === true;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  const distinctId = consent && key ? distinctIdFrom(jar.get(`ph_${key}_posthog`)?.value) : null;
  return { consent, distinctId };
}

/** A five-minute cookie the browser reads and removes (`lib/analytics/events.ts`), so not httpOnly. */
async function markForTheBrowser(name: string): Promise<void> {
  (await cookies()).set(name, "1", {
    httpOnly: false,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 300,
  });
}

/**
 * After a sign-in, a registration or a sign-out (D124): the next page asks for the visitor again
 * (`VISITOR_CHANGED_COOKIE`), so the header learns the customer and their cart, and PostHog follows
 * them. M7 T109: with or without a PostHog key, since a cart held back for its customer (D144)
 * comes back only at the sign-in, and the header had counted it as none.
 */
export async function markVisitorChanged(): Promise<void> {
  await markForTheBrowser(VISITOR_CHANGED_COOKIE);
}

/**
 * The register action's mark for the `signed_up` event (D124), which the page it lands on sends
 * (`VisitorSource`, `lib/analytics/events.ts`). Only with a PostHog key in the build and the
 * visitor's analytics consent: otherwise nothing would send it.
 */
export async function markSignedUp(): Promise<void> {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim()) return;
  await markVisitorChanged();
  if (!(await getAnalyticsConsent()).consent) return;
  await markForTheBrowser(SIGNED_UP_COOKIE);
}
