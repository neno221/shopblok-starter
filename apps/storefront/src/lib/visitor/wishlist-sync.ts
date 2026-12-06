import type { mergeWishlistAction } from "../actions/wishlist";
import { setWishlist } from "./store";
import { clearGuestWishlist, readGuestWishlist } from "./wishlist";

export const GUEST_WISHLIST_KEY = "shopblok:wishlist";

type MergeAction = typeof mergeWishlistAction;

let mergeInFlight: Promise<void> | null = null;

export function hasStoredGuestWishlist(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GUEST_WISHLIST_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Merges the guest's `localStorage` wishlist once when a customer is signed in, clearing
 * `shopblok:wishlist` only when the merge action succeeds so failures retry on the next page.
 */
export async function syncGuestWishlistOnSignIn(
  market: string,
  mergeFn?: MergeAction,
): Promise<void> {
  const guestItems = readGuestWishlist();
  if (guestItems.length === 0) return;
  if (mergeInFlight !== null) return mergeInFlight;

  mergeInFlight = (async () => {
    try {
      const runMerge = mergeFn ?? (await import("../actions/wishlist")).mergeWishlistAction;
      const result = await runMerge({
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
