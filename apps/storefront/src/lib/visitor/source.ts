// D60 (T47): the visitor store's source in the shop. A prerendered page holds no visitor's value
// (D44), so after hydration the island asks `/next/visitor`, which reads the httpOnly cookies, and
// hands the answer to the store. Once per page: a later change comes from the action that made it
// (`addToCart` answers the new count, which the caller gives `setCartCount`, and an answer that was
// out meanwhile keeps it). The consent choice is not the server's: it is the consent cookie's, which
// the browser reads (M6 D123), or the one the visitor made on this page while the request was out. A failed request leaves the store "unknown", so the header keeps its
// placeholder rather than showing a wrong 0.
import type { mergeWishlistAction } from "../actions/wishlist";
import { readConsentCookie } from "./consent-cookie";
import {
  getCartCountChanges,
  getSnapshot,
  getWishlistChanges,
  setVisitor,
  type Visitor,
} from "./store";

/** Where the island asks. */
export const VISITOR_ROUTE = "/next/visitor";

/** `wishlist.ts`' key, repeated so that module stays out of the first load. */
export const GUEST_WISHLIST_KEY = "shopblok:wishlist";

type VisitorAnswer = Pick<Visitor, "cartCount" | "customer" | "suggestion"> & {
  wishlist?: readonly string[] | null;
};

type MergeAction = typeof mergeWishlistAction;

function hasStoredGuestWishlist(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GUEST_WISHLIST_KEY) !== null;
  } catch {
    // Blocked storage: the list may be in `wishlist.ts`' memory, and reading it finds out
    // (bug audit 2026-12-19, M16). An empty one merges nothing.
    return true;
  }
}

function isAnswer(body: unknown): body is VisitorAnswer {
  if (typeof body !== "object" || body === null) return false;
  const { cartCount, customer, suggestion, wishlist } = body as Record<string, unknown>;
  return (
    typeof cartCount === "number" &&
    Number.isInteger(cartCount) &&
    cartCount >= 0 &&
    (customer === null || typeof customer === "object") &&
    (suggestion === null || typeof suggestion === "object") &&
    (wishlist === undefined ||
      wishlist === null ||
      (Array.isArray(wishlist) && wishlist.every((id) => typeof id === "string")))
  );
}

/**
 * Asks for the visitor and fills the store; resolves to whether it did. `market` is the page's
 * market key and `path` its public path (the suggestion links to the same page in the other
 * market). Credentials are the same origin's, so the cookies go with the request.
 */
export async function loadVisitor(
  market: string,
  path: string,
  fetcher: typeof fetch = fetch,
  mergeFn?: MergeAction,
): Promise<boolean> {
  const url = `${VISITOR_ROUTE}?${new URLSearchParams({ market, path })}`;
  const changes = getCartCountChanges();
  const wishlistEdits = getWishlistChanges();
  try {
    const response = await fetcher(url, { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return false;
    const body: unknown = await response.json();
    if (!isAnswer(body)) return false;
    const known = getSnapshot();
    // An add answered while this request was out knows a newer count than this answer.
    const newer = known !== "unknown" && getCartCountChanges() !== changes;
    const newerWishlist = known !== "unknown" && getWishlistChanges() !== wishlistEdits;
    const hasGuest = hasStoredGuestWishlist();
    let wishlist: readonly string[];
    if (newerWishlist) {
      wishlist = known.wishlist;
    } else if (body.wishlist != null) {
      wishlist = body.wishlist;
    } else if (hasGuest) {
      const { readGuestWishlistIds } = await import("./wishlist");
      wishlist = readGuestWishlistIds();
    } else {
      wishlist = [];
    }
    setVisitor({
      cartCount: newer ? known.cartCount : body.cartCount,
      consent: known === "unknown" ? readConsentCookie() : known.consent,
      customer: body.customer,
      suggestion: body.suggestion,
      wishlist,
    });
    if (body.customer !== null && hasGuest) {
      const { syncGuestWishlistOnSignIn } = await import("./wishlist-sync");
      await syncGuestWishlistOnSignIn(market, mergeFn);
    }
    return true;
  } catch {
    return false;
  }
}
