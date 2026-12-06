// D44 (T35, ADR 0004): what the browser knows about the visitor and a prerendered page cannot: the
// number of items in the cart and (T36) what they chose about cookies. A small external store that
// `useVisitor` reads with `useSyncExternalStore`; its server snapshot is "unknown", so a page
// rendered at build time or on the server never holds a visitor's value, whatever the store holds,
// and the browser fills it in after hydration. M2 gives it no source; M3 adds one, a route handler
// that reads the httpOnly cart cookie (SPEC §8.2), which the browser cannot read itself. The design
// system feeds it from fixtures (`design-system/components/visitor-fixture.tsx`), so its pages run
// the real island. Plain data and listeners, with no React: a snapshot stays the same object until
// the value changes, because `useSyncExternalStore` compares snapshots with `Object.is` and a new
// object on every read would render forever. The consent choice lives in a cookie the browser reads
// and writes (M6 D123, `consent-cookie.ts`): the source reads it, `chooseConsent` writes it.
// M3 (T47, D60) gives the store its source, `source.ts`, which asks `/next/visitor` once after
// hydration: the count, the signed-in customer's first name and the market suggestion.
import type { ConsentChoice, MarketSuggestion } from "@shopblok/registry/contracts";
import { readConsentCookie } from "./consent-cookie";

/**
 * The signed-in customer, as far as a page shows them (the header's greeting), and their Medusa id,
 * which PostHog identifies them by (M6 D124; never their e-mail).
 */
export type VisitorCustomer = { id?: string; firstName: string | null };

/** The market the banner suggests (D66), with its key for the `rememberMarket` action. */
export type VisitorSuggestion = MarketSuggestion & { market: string };

/** What the browser knows about the visitor. */
export type Visitor = {
  /** The number of items in the cart. */
  cartCount: number;
  /** What they chose about cookies (T36), or `null` before they choose: the banner is then shown. */
  consent: ConsentChoice | null;
  /** The signed-in customer, or `null` for a guest. */
  customer: VisitorCustomer | null;
  /** Another market to offer, or `null`: none, or the visitor chose one already. */
  suggestion: VisitorSuggestion | null;
  /** Product IDs in the visitor's wishlist (newest first). */
  wishlist: readonly string[];
};

const EMPTY_WISHLIST: readonly string[] = Object.freeze([]);

/** A full answer as the callers give it: a guest with nothing to suggest unless they say. */
export type VisitorInput = Omit<Visitor, "customer" | "suggestion" | "wishlist"> &
  Partial<Pick<Visitor, "customer" | "suggestion" | "wishlist">>;

/** The store's value: the visitor's, or "unknown" until the browser has it (and always on the server). */
export type VisitorSnapshot = Visitor | "unknown";

let current: VisitorSnapshot = "unknown";
const listeners = new Set<() => void>();

/** Calls `listener` after each change; returns the function that stops it. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The browser's value. */
export function getSnapshot(): VisitorSnapshot {
  return current;
}

/** The server's: never a visitor's value, so a prerendered page is the same for everyone (D44). */
export function getServerSnapshot(): VisitorSnapshot {
  return "unknown";
}

/**
 * Sets what the browser knows, the whole of it: the first, full answer (from an effect, or from a
 * request in M3). A later change to one part goes through `setCartCount` or `setConsent`, which keep
 * the other, so a new count never brings back a banner the visitor has answered (PR 58 review). On
 * the server the store would be the process's, shared by every request; the server snapshot
 * ignores it anyway.
 */
export function setVisitor(input: VisitorInput): void {
  const next: Visitor = { customer: null, suggestion: null, wishlist: EMPTY_WISHLIST, ...input };
  if (
    current !== "unknown" &&
    current.cartCount === next.cartCount &&
    sameConsent(current, next) &&
    sameCustomer(current.customer, next.customer) &&
    sameSuggestion(current.suggestion, next.suggestion) &&
    sameWishlist(current.wishlist, next.wishlist)
  )
    return;
  current = {
    cartCount: next.cartCount,
    consent: next.consent === null ? null : { ...next.consent },
    customer: next.customer === null ? null : { ...next.customer },
    suggestion: next.suggestion === null ? null : structuredClone(next.suggestion),
    wishlist: next.wishlist.length === 0 ? EMPTY_WISHLIST : Object.freeze([...next.wishlist]),
  };
  for (const listener of [...listeners]) listener();
}

/**
 * Records the visitor's choice about cookies (CookieConsent's accept, reject or save). Only a known
 * visitor can choose: the banner is not drawn before the browser knows them, so an unknown store
 * stays unknown.
 */
export function setConsent(consent: ConsentChoice): void {
  if (current === "unknown") return;
  setVisitor({ ...current, consent });
}

let cartCountChanges = 0;

/** How many times `setCartCount` ran: `loadVisitor` keeps a count set while its request was out. */
export function getCartCountChanges(): number {
  return cartCountChanges;
}

/**
 * A new number of items in the cart (after an add to cart, M3), keeping the visitor's cookie choice.
 * Before the first full answer it makes the visitor known with that count and nothing else, so an
 * add while `/next/visitor` is out, or after it failed, still shows (PR 73 review).
 */
export function setCartCount(cartCount: number): void {
  cartCountChanges += 1;
  setVisitor(
    current === "unknown" ? { cartCount, consent: readConsentCookie() } : { ...current, cartCount },
  );
}

let wishlistChanges = 0;

/** How many times `setWishlist` ran: `loadVisitor` keeps wishlist edits made while its request was out. */
export function getWishlistChanges(): number {
  return wishlistChanges;
}

/** Updates the visitor's wishlist IDs, preserving cart count, consent, customer, and suggestion. */
export function setWishlist(wishlist: readonly string[]): void {
  wishlistChanges += 1;
  setVisitor(
    current === "unknown"
      ? { cartCount: 0, consent: readConsentCookie(), wishlist }
      : { ...current, wishlist },
  );
}

function sameCustomer(a: VisitorCustomer | null, b: VisitorCustomer | null): boolean {
  if (a === null || b === null) return a === b;
  return a.firstName === b.firstName && a.id === b.id;
}

function sameSuggestion(a: VisitorSuggestion | null, b: VisitorSuggestion | null): boolean {
  if (a === null || b === null) return a === b;
  return a.market === b.market && a.suggested.href === b.suggested.href && a.message === b.message;
}

function sameConsent(a: Visitor, b: Visitor): boolean {
  if (a.consent === null || b.consent === null) return a.consent === b.consent;
  return a.consent.analytics === b.consent.analytics && a.consent.marketing === b.consent.marketing;
}

function sameWishlist(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Forgets the visitor: back to "unknown" (a sign-out, a test). */
export function resetVisitor(): void {
  if (current === "unknown") return;
  current = "unknown";
  for (const listener of [...listeners]) listener();
}
