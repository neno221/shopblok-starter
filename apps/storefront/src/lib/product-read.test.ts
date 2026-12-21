import { catalogs } from "@shopblok/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { wireCategories, wireHoodie } from "../test-support/medusa-wire";
import type { MarketContext } from "./market-context";
import { toCategoryTree } from "./medusa/categories";
import { toProductDto } from "./medusa/products";

// Bug audit 2026-12-19, H20: the product's read takes the category tree for the trail.

vi.mock("server-only", () => ({}));
const getProduct = vi.fn();
const listCategories = vi.fn();
vi.mock("./medusa/products", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getProduct: (...args: unknown[]) => getProduct(...args),
}));
vi.mock("./medusa/categories", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listCategories: (...args: unknown[]) => listCategories(...args),
}));
vi.mock("./cms/catalog", () => ({ readProductContent: async () => null }));
vi.mock("./cms/read", () => ({ cmsOrNull: (read: Promise<unknown>) => read }));

const { readMarketProduct } = await import("./product-read");

const context = {
  market: { medusaLocale: "el-GR" },
  region: { id: "reg_1" },
  hrefs: {
    product: (handle: string) => `/products/${handle}`,
    category: (handle: string) => `/categories/${handle}`,
  },
  url: (path: string) => path,
} as unknown as MarketContext;

const read = () =>
  readMarketProduct(context, catalogs.en, "tee", { draft: false, from: "product page" });

beforeEach(() => {
  getProduct.mockResolvedValue(
    toProductDto({
      ...wireHoodie,
      categories: [{ id: "pcat_tops", handle: "tops", name: "Μπλούζες" }],
    }),
  );
});

describe("readMarketProduct's trail", () => {
  it("goes down the market's category tree", async () => {
    listCategories.mockResolvedValue(toCategoryTree(wireCategories));
    const found = await read();
    expect(listCategories).toHaveBeenCalledWith("el-GR");
    expect(found?.detail.breadcrumbs.map((step) => step.href)).toEqual([
      "/",
      "/categories/apparel",
      "/categories/apparel/tops",
    ]);
  });

  it("is Home alone when the categories cannot be read, and the product is still shown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    listCategories.mockRejectedValue(new Error("down"));
    const found = await read();
    expect(found?.detail.breadcrumbs.map((step) => step.href)).toEqual(["/"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no category breadcrumb"));
    warn.mockRestore();
  });
});
