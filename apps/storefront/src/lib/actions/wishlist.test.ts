import { catalogs } from "@shopblok/i18n";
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

const getMarketContext = vi.fn();
vi.mock("../market-context", () => ({ getMarketContext }));

const readProductsByIds = vi.fn();
vi.mock("../medusa/products", () => ({ readProductsByIds }));

const readTemplates = vi.fn();
vi.mock("../cms/templates", () => ({
  readTemplates,
  templatesFrom: () => ({ wishlist: "list" }),
}));

const messagesFor = vi.fn();
vi.mock("../../i18n/market-messages", () => ({ messagesFor }));

const {
  addWishlistHandler,
  removeWishlistHandler,
  mergeWishlistHandler,
  renderGuestWishlistHandler,
} = await import("./wishlist-handlers");

beforeEach(() => {
  vi.clearAllMocks();
  getCustomer.mockResolvedValue({ id: "cus_1", firstName: "Ada" });
  features.mockResolvedValue({ reviews: true, wishlist: true, compare: true });
  getMarketContext.mockResolvedValue({
    market: { key: "en-us", language: "en", medusaLocale: "en-US" },
    region: { id: "reg_us" },
    hrefs: { product: (handle: string) => `/us/products/${handle}` },
    url: (path: string) => `/us${path}`,
  });
  messagesFor.mockResolvedValue(catalogs.en);
  readTemplates.mockResolvedValue(null);
  readProductsByIds.mockResolvedValue([]);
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

  it("renders guest wishlist entries only for valid prod_ ids when feature is enabled", async () => {
    expect(await renderGuestWishlistHandler("en-us", [{ productId: "bad_id" }])).toBeNull();

    features.mockResolvedValue({ reviews: true, wishlist: false, compare: true });
    expect(await renderGuestWishlistHandler("en-us", [{ productId: "prod_1" }])).toBeNull();

    features.mockResolvedValue({ reviews: true, wishlist: true, compare: true });
    readProductsByIds.mockResolvedValue([
      {
        id: "prod_1",
        handle: "hoodie",
        title: "Hoodie",
        subtitle: null,
        description: "",
        thumbnail: null,
        images: [],
        options: [],
        variants: [
          {
            id: "var_1",
            title: "Default",
            sku: null,
            options: {},
            price: { amount: 50, currencyCode: "usd" },
            compareAt: null,
            saleListId: null,
            stock: { status: "in-stock" },
            available: true,
            thumbnail: null,
          },
        ],
        categories: [],
        collectionId: null,
        tagIds: [],
      },
    ]);

    const res = await renderGuestWishlistHandler("en-us", [
      { productId: "prod_1" },
      { productId: "prod_missing" },
    ]);
    expect(res?.variant).toBe("list");
    expect(res?.items).toHaveLength(2);
    expect(res?.items[0]).toMatchObject({ id: "prod_1", availableInMarket: true });
    expect(res?.items[1]).toMatchObject({ id: "prod_missing", availableInMarket: false });
  });
});
