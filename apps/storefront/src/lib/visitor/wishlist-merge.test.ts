// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions/wishlist", () => ({
  addWishlistAction: vi.fn(),
  removeWishlistAction: vi.fn(),
  mergeWishlistAction: vi.fn(),
}));

import { loadVisitor } from "./source";
import { syncGuestWishlistOnSignIn } from "./wishlist-sync";
import { getSnapshot, resetVisitor } from "./store";
import {
  GUEST_WISHLIST_KEY,
  readGuestWishlist,
  resetGuestWishlistStore,
  toggleGuestWishlist,
} from "./wishlist";

beforeEach(() => {
  window.localStorage.clear();
  resetGuestWishlistStore();
  resetVisitor();
});

afterEach(() => {
  window.localStorage.clear();
  resetGuestWishlistStore();
  resetVisitor();
});

describe("wishlist merge on sign-in (D164)", () => {
  it("merges once when customer is signed in, clears localStorage on success, and updates store", async () => {
    toggleGuestWishlist("prod_Guest1", "var_1");
    toggleGuestWishlist("prod_Guest2");

    const mergeFn = vi.fn(async () => ({
      ok: true as const,
      data: { productIds: ["prod_Guest2", "prod_Guest1", "prod_Existing"] },
    }));

    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            cartCount: 0,
            customer: { id: "cus_1", firstName: "Ada" },
            suggestion: null,
            wishlist: ["prod_Existing"],
          }),
          { status: 200 },
        ),
    );

    expect(await loadVisitor("en-us", "/us", fetcher as unknown as typeof fetch, mergeFn)).toBe(
      true,
    );
    expect(mergeFn).toHaveBeenCalledTimes(1);
    expect(mergeFn).toHaveBeenCalledWith({
      market: "en-us",
      items: [{ productId: "prod_Guest2" }, { productId: "prod_Guest1", variantId: "var_1" }],
    });
    expect(window.localStorage.getItem(GUEST_WISHLIST_KEY)).toBeNull();
    expect(readGuestWishlist()).toEqual([]);
    expect(getSnapshot()).toMatchObject({
      wishlist: ["prod_Guest2", "prod_Guest1", "prod_Existing"],
    });
  });

  it("keeps localStorage intact when merge fails so the next page retries", async () => {
    toggleGuestWishlist("prod_Retry1");
    const mergeFn = vi.fn(async () => ({
      ok: false as const,
      errors: {},
      form: "unavailable" as const,
    }));

    await syncGuestWishlistOnSignIn("en-us", mergeFn);

    expect(mergeFn).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(GUEST_WISHLIST_KEY)).not.toBeNull();
    expect(readGuestWishlist().map((i) => i.productId)).toEqual(["prod_Retry1"]);
  });

  it("deduplicates concurrent sign-in merges with the in-flight lock", async () => {
    toggleGuestWishlist("prod_Lock1");
    let resolveMerge: (res: { ok: true; data: { productIds: string[] } }) => void = () => undefined;
    const mergeFn = vi.fn(
      () =>
        new Promise<{ ok: true; data: { productIds: string[] } }>((resolve) => {
          resolveMerge = resolve;
        }),
    );

    const p1 = syncGuestWishlistOnSignIn("en-us", mergeFn);
    const p2 = syncGuestWishlistOnSignIn("en-us", mergeFn);
    expect(mergeFn).toHaveBeenCalledTimes(1);

    resolveMerge({ ok: true, data: { productIds: ["prod_Lock1"] } });
    await Promise.all([p1, p2]);
    expect(readGuestWishlist()).toEqual([]);
  });
});
