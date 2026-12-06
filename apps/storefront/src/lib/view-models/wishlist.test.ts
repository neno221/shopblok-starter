import { WishlistEntry } from "@shopblok/registry/contracts";
import { describe, expect, it } from "vitest";
import type { ProductDto } from "../medusa/products";
import { toWishlistEntries } from "./wishlist";

const context = {
  hrefs: { product: (handle: string) => `/us/products/${handle}` },
  url: (path: string) => `/us${path}`,
};

const product = (overrides: Partial<ProductDto> = {}): ProductDto => ({
  id: "prod_1",
  handle: "hoodie",
  title: "Heritage Hoodie",
  subtitle: null,
  description: "",
  thumbnail: null,
  images: [],
  options: [],
  variants: [
    {
      id: "var_1",
      title: "M / Black",
      sku: null,
      options: {},
      price: { amount: 64, currencyCode: "usd" },
      compareAt: null,
      saleListId: null,
      stock: { status: "in-stock" },
      available: true,
      thumbnail: null,
    },
    {
      id: "var_2",
      title: "L / Black",
      sku: null,
      options: {},
      price: { amount: 64, currencyCode: "usd" },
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
  ...overrides,
});

describe("toWishlistEntries (M8 T126)", () => {
  it("maps live products, chosen variants, and unavailable products in order", () => {
    const entries = toWishlistEntries(
      [
        { productId: "prod_1", variantId: "var_2" },
        { productId: "prod_missing" },
        { productId: "prod_1", variantId: "var_1" },
      ],
      [product()],
      context,
      "No longer available",
    );
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(WishlistEntry.safeParse(entry).success).toBe(true);
    }
    expect(entries[0]).toMatchObject({
      id: "prod_1",
      title: "Heritage Hoodie",
      href: "/us/products/hoodie",
      chosenVariantId: "var_2",
      chosenVariantLabel: "L / Black",
      availableInMarket: true,
      inStock: true,
    });
    expect(entries[1]).toEqual({
      id: "prod_missing",
      title: "No longer available",
      href: "/us/store",
      choices: [],
      availableInMarket: false,
      inStock: false,
    });
  });

  it("marks products without a region price as unavailable in market", () => {
    const unpriced = product({
      id: "prod_eu",
      variants: [
        {
          id: "var_eu",
          title: "Default",
          sku: null,
          options: {},
          price: null,
          compareAt: null,
          saleListId: null,
          stock: { status: "in-stock" },
          available: true,
          thumbnail: null,
        },
      ],
    });
    const [entry] = toWishlistEntries(
      [{ productId: "prod_eu" }],
      [unpriced],
      context,
      "No longer available",
    );
    expect(entry).toMatchObject({
      id: "prod_eu",
      title: "Heritage Hoodie",
      availableInMarket: false,
      inStock: false,
    });
  });
});
