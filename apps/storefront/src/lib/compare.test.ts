import { catalogs } from "@shopblok/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const readComparisonTemplate = vi.fn();
const readProductsByIds = vi.fn();
const readProductMetadata = vi.fn();
const readProductRatings = vi.fn();

vi.mock("./cms/templates", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    readComparisonTemplate: (...args: unknown[]) => readComparisonTemplate(...args),
  };
});

vi.mock("./medusa/products", () => ({
  readProductsByIds: (...args: unknown[]) => readProductsByIds(...args),
  readProductMetadata: (...args: unknown[]) => readProductMetadata(...args),
}));

vi.mock("./medusa/reviews", () => ({
  readProductRatings: (...args: unknown[]) => readProductRatings(...args),
}));

import { COMPARISON_DEFAULTS } from "./cms/templates";
import { buildComparePage, parseCompareIds, readComparePage } from "./compare";
import type { MarketContext } from "./market-context";
import type { ProductDto } from "./medusa/products";

function dto(id: string, handle: string, available = true, variants = 1): ProductDto {
  return {
    id,
    handle,
    title: `Title ${id}`,
    subtitle: null,
    description: "",
    thumbnail: `https://example.com/${id}.jpg`,
    images: [{ id: `img_${id}`, url: `https://example.com/${id}.jpg` }],
    categories: [],
    collectionId: null,
    tagIds: [],
    options: [
      {
        id: "opt_size",
        title: "Size",
        values: [
          { id: "val_s", value: "S" },
          ...(variants > 1 ? [{ id: "val_m", value: "M" }] : []),
        ],
      },
    ],
    variants: Array.from({ length: variants }, (_, index) => ({
      id: `var_${id}_${index}`,
      title: `V${index}`,
      sku: null,
      saleListId: null,
      thumbnail: null,
      options: { opt_size: index === 0 ? "val_s" : "val_m" },
      price: { amount: 5000 + index * 500, currencyCode: "EUR" },
      compareAt: null,
      available,
      stock: available ? { status: "in-stock" } : { status: "out" },
    })),
  };
}

const context = {
  market: { key: "en-us", medusaLocale: "en", htmlLang: "en", language: "en" },
  region: { id: "reg_1", currencyCode: "EUR", countries: ["US"] },
  hrefs: {
    product: (handle: string) => `/en-us/products/${handle}`,
    category: (handle: string) => `/en-us/categories/${handle}`,
    collection: (handle: string) => `/en-us/collections/${handle}`,
    home: "/en-us",
    store: "/en-us/store",
    cart: "/en-us/cart",
  },
  url: (path: string) => `/en-us${path === "/" ? "" : path}`,
} as unknown as MarketContext;

describe("compare query & page builder (T123)", () => {
  beforeEach(() => {
    readComparisonTemplate.mockReset();
    readProductsByIds.mockReset();
    readProductMetadata.mockReset();
    readProductRatings.mockReset();
  });

  it("validates, deduplicates, and caps ?ids= at 4", () => {
    expect(parseCompareIds(undefined)).toEqual([]);
    expect(
      parseCompareIds("prod_1, ../evil, prod_2, prod_1, javascript:x, prod_3, prod_4, prod_5"),
    ).toEqual(["prod_1", "prod_2", "prod_3", "prod_4"]);
    expect(parseCompareIds(["prod_a", "bad!", "prod_b,prod_a"])).toEqual(["prod_a", "prod_b"]);
  });

  it("skips Medusa when fewer than 2 valid ids are present", async () => {
    const result = await readComparePage(context, catalogs.en, "prod_1");
    expect(result.products).toEqual([]);
    expect(result.storeHref).toBe("/en-us/store");
    expect(readProductsByIds).not.toHaveBeenCalled();
    expect(readProductRatings).not.toHaveBeenCalled();
  });

  it("builds columns with rating, option, and metadata rows, variant info, and removeHrefs", () => {
    const page = buildComparePage({
      context,
      messages: catalogs.en,
      config: { ...COMPARISON_DEFAULTS, rows: [{ key: "fabric", label: "Fabric" }] },
      products: [dto("prod_1", "shirt", true, 1), dto("prod_2", "jacket", false, 2)],
      metadata: { prod_1: { fabric: "Linen" }, prod_2: {} },
      ratings: { prod_1: { average: 4.5, count: 12 }, prod_2: { average: 0, count: 0 } },
      reviewsEnabled: true,
    });

    expect(page.products).toHaveLength(2);
    expect(page.products[0]).toMatchObject({
      id: "prod_1",
      variantCount: 1,
      variantId: "var_prod_1_0",
      available: true,
      removeHref: "/en-us/compare?ids=prod_2",
    });
    expect(page.products[1]).toMatchObject({
      id: "prod_2",
      variantCount: 2,
      available: false,
      removeHref: "/en-us/compare?ids=prod_1",
    });
    expect(page.products[1]?.variantId).toBeUndefined();
    expect(page.rows).toEqual([
      { label: catalogs.en.templates.compare.rating, values: ["4.5 out of 5, 12 reviews", null] },
      { label: "Size", values: ["S", "S, M"] },
      { label: "Fabric", values: ["Linen", null] },
    ]);
  });

  // Bug audit 2026-12-19, M15.
  it("is sold out when the only variant in stock has no price in the region", () => {
    const mixed = dto("prod_1", "one", true, 2);
    const [first, second] = mixed.variants;
    const product: ProductDto = {
      ...mixed,
      variants: [
        { ...first!, available: false, stock: { status: "out" } },
        { ...second!, price: null },
      ],
    };
    const page = buildComparePage({
      context,
      messages: catalogs.en,
      config: COMPARISON_DEFAULTS,
      products: [product, dto("prod_2", "two")],
      metadata: {},
    });
    expect(page.products.map((column) => column.available)).toEqual([false, true]);
  });

  it("fetches uncached ratings via readProductRatings only when reviewsEnabled and showRating are true (SEC-06)", async () => {
    readComparisonTemplate.mockResolvedValue({
      id: 1,
      updatedAt: "2026-12-05T12:00:00Z",
      comparison: { showOptions: true, showRating: true, rows: [] },
    });
    readProductsByIds.mockResolvedValue([
      dto("prod_1", "shirt", true, 1),
      dto("prod_2", "jacket", true, 1),
    ]);
    readProductRatings.mockResolvedValue({
      prod_1: { average: 4.8, count: 5 },
    });

    const withReviews = await readComparePage(context, catalogs.en, "prod_1,prod_2", {
      reviewsEnabled: true,
    });
    expect(readProductRatings).toHaveBeenCalledWith(["prod_1", "prod_2"]);
    expect(withReviews.rows[0]).toEqual({
      label: catalogs.en.templates.compare.rating,
      values: ["4.8 out of 5, 5 reviews", null],
    });

    readProductRatings.mockReset();
    const withoutReviews = await readComparePage(context, catalogs.en, "prod_1,prod_2", {
      reviewsEnabled: false,
    });
    expect(readProductRatings).not.toHaveBeenCalled();
    expect(withoutReviews.rows).toEqual([{ label: "Size", values: ["S", "S"] }]);
  });

  it("sorts product ids for uncached readProductMetadata while preserving URL order, and forwards draft mode", async () => {
    readComparisonTemplate.mockResolvedValue({
      id: 1,
      updatedAt: "2026-12-05T12:00:00Z",
      comparison: {
        showOptions: false,
        showRating: false,
        rows: [{ key: "fabric", label: "Fabric" }],
      },
    });
    readProductsByIds.mockResolvedValue([
      dto("prod_2", "jacket", true, 1),
      dto("prod_1", "shirt", true, 1),
    ]);
    readProductMetadata.mockResolvedValue({
      prod_1: { fabric: "Linen" },
      prod_2: { fabric: "Wool" },
    });

    const page = await readComparePage(context, catalogs.en, "prod_2,prod_1", {
      draft: true,
    });

    expect(readComparisonTemplate).toHaveBeenCalledWith({
      market: context.market,
      draft: true,
    });
    expect(readProductMetadata).toHaveBeenCalledWith(["prod_1", "prod_2"], ["fabric"]);
    expect(page.products.map((p) => p.id)).toEqual(["prod_2", "prod_1"]);
    expect(page.rows).toEqual([{ label: "Fabric", values: ["Wool", "Linen"] }]);
  });
});
