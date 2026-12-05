// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GUEST_WISHLIST_KEY,
  MAX_WISHLIST_ITEMS,
  clearGuestWishlist,
  getGuestWishlistSnapshot,
  getServerWishlistSnapshot,
  readGuestWishlistIds,
  resetGuestWishlistStore,
  subscribeGuestWishlist,
  toggleGuestWishlist,
} from "./wishlist";

beforeEach(() => {
  window.localStorage.clear();
  resetGuestWishlistStore();
});

afterEach(() => {
  window.localStorage.clear();
  resetGuestWishlistStore();
});

describe("guest wishlist store (D44, D164)", () => {
  it("returns cached empty snapshot on server and initially in browser", () => {
    expect(getServerWishlistSnapshot()).toEqual([]);
    const first = getGuestWishlistSnapshot();
    expect(first).toEqual([]);
    expect(getGuestWishlistSnapshot()).toBe(first);
    expect(readGuestWishlistIds()).toEqual([]);
  });

  it("validates stored items, deduplicates, and caps at 100 newest-first", () => {
    const entries = [
      { productId: "invalid-id", addedAt: 1 },
      { productId: "prod_Valid1", variantId: "var_1", addedAt: 10 },
      { productId: "prod_Valid1", variantId: "var_dup", addedAt: 20 },
      ...Array.from({ length: 105 }, (_, i) => ({
        productId: `prod_Extra${i}`,
        addedAt: 100 + i,
      })),
    ];
    window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(entries));
    const snapshot = getGuestWishlistSnapshot();
    expect(snapshot).toHaveLength(MAX_WISHLIST_ITEMS);
    expect(snapshot[0]).toEqual({ productId: "prod_Valid1", variantId: "var_1", addedAt: 10 });
    expect(readGuestWishlistIds()[0]).toBe("prod_Valid1");
  });

  it("toggles items newest-first, enforces 100-item cap, and clears cleanly", () => {
    const listener = vi.fn();
    const stop = subscribeGuestWishlist(listener);

    const added1 = toggleGuestWishlist("prod_First1", "var_a");
    expect(added1).toEqual({
      ok: true,
      action: "added",
      count: 1,
      productIds: ["prod_First1"],
    });

    const added2 = toggleGuestWishlist("prod_Second2");
    expect(added2).toEqual({
      ok: true,
      action: "added",
      count: 2,
      productIds: ["prod_Second2", "prod_First1"],
    });

    const removed = toggleGuestWishlist("prod_First1");
    expect(removed).toEqual({
      ok: true,
      action: "removed",
      count: 1,
      productIds: ["prod_Second2"],
    });

    // Fill to 100 and verify 101st is refused.
    for (let i = 0; i < 99; i += 1) {
      expect(toggleGuestWishlist(`prod_Cap${i}`).ok).toBe(true);
    }
    const overflow = toggleGuestWishlist("prod_Overflow");
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) expect(overflow.reason).toBe("full");

    clearGuestWishlist();
    expect(window.localStorage.getItem(GUEST_WISHLIST_KEY)).toBeNull();
    expect(getGuestWishlistSnapshot()).toEqual([]);
    expect(readGuestWishlistIds()).toEqual([]);
    expect(listener).toHaveBeenCalled();

    stop();
  });
});
