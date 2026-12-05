import { beforeEach, describe, expect, it, vi } from "vitest";
import { MedusaRequestError } from "../medusa/sdk";

const getCustomer = vi.fn();
vi.mock("../medusa/customer", () => ({ getCustomer }));

const features = vi.fn();
vi.mock("../cms/features", () => ({ features }));

const addCustomerWishlistItem = vi.fn();
const removeCustomerWishlistItem = vi.fn();
const mergeCustomerWishlist = vi.fn();
vi.mock("../medusa/wishlist", () => ({
  WISHLIST_MAX_ITEMS: 100,
  addCustomerWishlistItem,
  removeCustomerWishlistItem,
  mergeCustomerWishlist,
}));

const { addWishlistHandler, removeWishlistHandler, mergeWishlistHandler } =
  await import("./wishlist-handlers");

beforeEach(() => {
  vi.clearAllMocks();
  getCustomer.mockResolvedValue({ id: "cus_1", firstName: "Ada" });
  features.mockResolvedValue({ reviews: true, wishlist: true, compare: true });
});

describe("wishlist server actions (D164, D167)", () => {
  it("requires a signed-in customer", async () => {
    getCustomer.mockResolvedValue(null);
    const res = await addWishlistHandler({ productId: "prod_1" });
    expect(res).toMatchObject({ ok: false, form: "unauthorized" });
    expect(addCustomerWishlistItem).not.toHaveBeenCalled();
  });

  it("returns not-found when features.wishlist is disabled", async () => {
    features.mockResolvedValue({ reviews: true, wishlist: false, compare: true });
    const res = await addWishlistHandler({ productId: "prod_1" });
    expect(res).toMatchObject({ ok: false, form: "not-found" });
    expect(addCustomerWishlistItem).not.toHaveBeenCalled();
  });

  it("adds, removes, and merges wishlist items through Medusa", async () => {
    addCustomerWishlistItem.mockResolvedValue({ items: [], productIds: ["prod_1"] });
    const addRes = await addWishlistHandler({
      market: "en-us",
      productId: "prod_1",
      variantId: "var_1",
    });
    expect(addRes).toEqual({ ok: true, data: { productIds: ["prod_1"] } });
    expect(addCustomerWishlistItem).toHaveBeenCalledWith("prod_1", "var_1");

    removeCustomerWishlistItem.mockResolvedValue({ items: [], productIds: [] });
    const removeRes = await removeWishlistHandler({ market: "en-us", productId: "prod_1" });
    expect(removeRes).toEqual({ ok: true, data: { productIds: [] } });
    expect(removeCustomerWishlistItem).toHaveBeenCalledWith("prod_1");

    mergeCustomerWishlist.mockResolvedValue({ items: [], productIds: ["prod_2", "prod_1"] });
    const mergeRes = await mergeWishlistHandler({
      market: "en-us",
      items: [{ productId: "prod_2" }, { productId: "prod_1", variantId: "var_1" }],
    });
    expect(mergeRes).toEqual({ ok: true, data: { productIds: ["prod_2", "prod_1"] } });
  });

  it("maps 429 rate-limit refusals to too-many with retryAfter", async () => {
    mergeCustomerWishlist.mockRejectedValue(
      new MedusaRequestError("Rate limit exceeded; retry after 120 s.", "rejected", 429),
    );
    const res = await mergeWishlistHandler({ items: [{ productId: "prod_1" }] });
    expect(res).toMatchObject({ ok: false, form: "too-many", retryAfter: 120 });
  });
});
