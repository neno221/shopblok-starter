import { afterEach, describe, expect, it, vi } from "vitest";
import { seeded } from "../markets/test-maps";
import { listMarkets } from "../markets/market";
import { SITEMAP_LIMIT } from "./sitemap";

// M7 D147 (T110), PR 155's review, M9 T138 (GAP-04): `sitemapIds` uses cached count-only queries
// and falls back to full `marketAddresses` enumeration only when a market's upper bound exceeds
// 50,000 URLs; one market whose reads fail keeps one sitemap with a warning.

const state = vi.hoisted(() => ({
  failing: new Set<string>(),
  regionByCountry: new Map<string, string>(),
  productCount: 0,
  categoryCount: 0,
  collectionCount: 0,
  pageCount: 0,
  postCount: 0,
  fullPages: {} as Record<string, { path: string }>,
  productListCalls: [] as Record<string, unknown>[],
  readPagePathsCalls: 0,
  readPostSlugsCalls: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("../prerender", () => ({ buildReadsMedusa: () => true }));
vi.mock("../cache", () => ({
  CATALOG_LIFE: "hours",
  cached: (load: (...args: unknown[]) => Promise<unknown>) => load,
}));
vi.mock("../cms/read", () => ({
  cmsRead:
    (load: (payload: unknown, query: unknown) => Promise<unknown>, opts?: { name?: string }) =>
    async (reader: { market: { language: string } }) => {
      if (opts?.name === "seo:sitemap:page-count") return state.pageCount;
      if (opts?.name === "seo:sitemap:post-count") return state.postCount;
      return load(
        { find: async () => ({ docs: [] }), count: async () => ({ totalDocs: 0 }) },
        { locale: reader.market.language, overrideAccess: false, user: null },
      );
    },
}));
vi.mock("../cms/pages", () => ({
  readPagePaths: async () => {
    state.readPagePathsCalls += 1;
    return { byId: state.fullPages };
  },
  readHomepageId: async () => undefined,
}));
vi.mock("../cms/posts", () => ({
  readPostSlugs: async () => {
    state.readPostSlugsCalls += 1;
    return { byId: {} };
  },
}));
vi.mock("../medusa/regions", () => ({
  getRegionForCountry: async (country: string) => {
    if (state.failing.has(country)) throw new Error("connect ECONNREFUSED medusa:9000");
    const id = state.regionByCountry.get(country);
    return id === undefined ? undefined : { id };
  },
}));
vi.mock("../medusa/sdk", () => ({
  medusaRequest: async (
    run: (sdk: {
      store: {
        product: { list: (params: Record<string, unknown>) => Promise<unknown> };
        category: { list: (params: Record<string, unknown>) => Promise<unknown> };
        collection: { list: (params: Record<string, unknown>) => Promise<unknown> };
      };
    }) => Promise<unknown>,
  ) =>
    run({
      store: {
        product: {
          list: async (params) => {
            state.productListCalls.push(params);
            return { products: [], count: state.productCount };
          },
        },
        category: {
          list: async () => ({ product_categories: [], count: state.categoryCount }),
        },
        collection: {
          list: async () => ({ collections: [], count: state.collectionCount }),
        },
      },
    }),
}));

const { sitemapIds } = await import("./sitemap-data");

afterEach(() => {
  state.failing.clear();
  state.regionByCountry.clear();
  state.productCount = 0;
  state.categoryCount = 0;
  state.collectionCount = 0;
  state.pageCount = 0;
  state.postCount = 0;
  state.fullPages = {};
  state.productListCalls = [];
  state.readPagePathsCalls = 0;
  state.readPostSlugsCalls = 0;
  vi.restoreAllMocks();
});

describe("sitemapIds count-only fast path and failure handling (T110, M9 T138 / GAP-04)", () => {
  it("uses count-only queries (limit: 1, fields: id) and skips full enumeration below 50,000 URLs", async () => {
    state.regionByCountry.set("us", "reg_us");
    state.productCount = 250;
    state.categoryCount = 12;
    state.collectionCount = 4;
    state.pageCount = 15;
    state.postCount = 20;

    const ids = await sitemapIds(seeded);

    expect(ids).toEqual(Object.fromEntries(listMarkets(seeded).map((m) => [m.key, [m.key]])));
    expect(state.readPagePathsCalls).toBe(0);
    expect(state.readPostSlugsCalls).toBe(0);
    expect(state.productListCalls).toEqual([{ region_id: "reg_us", fields: "id", limit: 1 }]);
  });

  it("falls back to full enumeration only when upper bound exceeds 50,000 URLs", async () => {
    const us = listMarkets(seeded).find((m) => m.key === "en-us")!;
    state.pageCount = SITEMAP_LIMIT;
    state.fullPages = Object.fromEntries(
      Array.from({ length: SITEMAP_LIMIT + 5 }, (_, i) => [String(i + 1), { path: `p-${i + 1}` }]),
    );

    const ids = await sitemapIds(seeded, [us]);

    expect(ids).toEqual({ "en-us": ["en-us", "en-us_2"] });
    expect(state.readPagePathsCalls).toBeGreaterThan(0);
    expect(state.readPostSlugsCalls).toBeGreaterThan(0);
  });

  it("queries and returns only the requested host markets when a market subset is passed", async () => {
    state.regionByCountry.set("us", "reg_us");
    state.regionByCountry.set("gb", "reg_gb");
    const gb = listMarkets(seeded).find((m) => m.key === "en-gb")!;

    const ids = await sitemapIds(seeded, [gb]);

    expect(ids).toEqual({ "en-gb": ["en-gb"] });
    expect(state.productListCalls).toEqual([{ region_id: "reg_gb", fields: "id", limit: 1 }]);
  });

  it("keeps one sitemap for a market whose read throws, with a warning, and the others' as they are", async () => {
    state.failing.add("us");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ids = await sitemapIds(seeded);
    expect(ids["en-us"]).toEqual(["en-us"]);
    expect(ids["en-gb"]).toEqual(["en-gb"]);
    expect(Object.keys(ids)).toEqual(listMarkets(seeded).map((m) => m.key));
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^sitemap: en-us's addresses could not be read/),
    );
  });
});
