// D60 (T47): the visitor store's source in the shop. A prerendered page holds no visitor's value
// (D44), so after hydration the island asks `/next/visitor`, which reads the httpOnly cookies, and
// hands the answer to the store. Once per page: a later change comes from the action that made it
// (`addToCart` answers the new count, which the caller gives `setCartCount`, and an answer that was
// out meanwhile keeps it). The consent choice is not the server's: it is the consent cookie's, which
// the browser reads (M6 D123), or the one the visitor made on this page while the request was out. A failed request leaves the store "unknown", so the header keeps its
// placeholder rather than showing a wrong 0.
import { mergeWishlistAction } from "../actions/wishlist";
import { readConsentCookie } from "./consent-cookie";
import {
  getCartCountChanges,
  getSnapshot,
  getWishlistChanges,
  setVisitor,
  setWishlist,
  type Visitor,
} from "./store";
import { clearGuestWishlist, readGuestWishlist, readGuestWishlistIds } from "./wishlist";

/** Where the island asks. */
export const VISITOR_ROUTE = "/next/visitor";

type VisitorAnswer = Pick<Visitor, "cartCount" | "customer" | "suggestion"> & {
  wishlist?: readonly string[] | null;
};

type MergeAction = typeof mergeWishlistAction;

let mergeInFlight: Promise<void> | null = null;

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
 * Merges the guest's `localStorage` wishlist once when a customer is signed in, clearing
 * `shopblok:wishlist` only when the merge action succeeds so failures retry on the next page.
 */
export async function syncGuestWishlistOnSignIn(
  market: string,
  mergeFn: MergeAction = mergeWishlistAction,
): Promise<void> {
  const guestItems = readGuestWishlist();
  if (guestItems.length === 0) return;
  if (mergeInFlight !== null) return mergeInFlight;

  mergeInFlight = (async () => {
    try {
      const result = await mergeFn({
        market,
        items: guestItems.map((entry) => ({
          productId: entry.productId,
          ...(entry.variantId ? { variantId: entry.variantId } : {}),
        })),
      });
      if (result.ok) {
        clearGuestWishlist();
        setWishlist(result.data.productIds);
      }
    } catch {
      // Keep localStorage intact on failure so the next page load retries.
    } finally {
      mergeInFlight = null;
    }
  })();

  return mergeInFlight;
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
  mergeFn: MergeAction = mergeWishlistAction,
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
    const wishlist = newerWishlist ? known.wishlist : (body.wishlist ?? readGuestWishlistIds());
    setVisitor({
      cartCount: newer ? known.cartCount : body.cartCount,
      consent: known === "unknown" ? readConsentCookie() : known.consent,
      customer: body.customer,
      suggestion: body.suggestion,
      wishlist,
    });
    if (body.customer !== null && readGuestWishlist().length > 0) {
      await syncGuestWishlistOnSignIn(market, mergeFn);
    }
    return true;
  } catch {
    return false;
  }
}
