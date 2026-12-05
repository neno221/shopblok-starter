import { catalogs } from "@shopblok/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const readComparisonTemplate = vi.fn();
const readProductsByIds = vi.fn();
const listProductMetadata = vi.fn();

vi.mock("./cms/templates", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    readComparisonTemplate: (...args: unknown[]) => readComparisonTemplate(...args),
  };
});

vi.mock("./medusa/products", () => ({
  readProductsByIds: (...args: unknown[]) => readProductsByIds(...args),
  listProductMetadata: (...args: unknown[]) => listProductMetadata(...args),
}));

import { COMPARISON_DEFAULTS } from "./cms/templates";
import { buildComparePage, parseCompareIds, readComparePage } from "./compare";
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
} as never;

describe("compare query & page builder (T123)", () => {
  beforeEach(() => {
    readComparisonTemplate.mockReset();
    readProductsByIds.mockReset();
    listProductMetadata.mockReset();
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
  });

  it("builds columns with option rows, configured metadata rows, variant info, and removeHrefs", () => {
    const page = buildComparePage({
      context,
      messages: catalogs.en,
      config: { ...COMPARISON_DEFAULTS, rows: [{ key: "fabric", label: "Fabric" }] },
      products: [dto("prod_1", "shirt", true, 1), dto("prod_2", "jacket", false, 2)],
      metadata: { prod_1: { fabric: "Linen" }, prod_2: {} },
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
      { label: "Size", values: ["S", "S, M"] },
      { label: "Fabric", values: ["Linen", null] },
    ]);
  });
});
