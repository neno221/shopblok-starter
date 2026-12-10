import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLISHABLE_KEY, stubMedusaFetch } from "../../test-support/medusa-fetch";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

describe("medusa reviews cache bounding (M9 T133, SEC-06)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("MEDUSA_BACKEND_URL", "http://medusa.test:9000");
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY", PUBLISHABLE_KEY);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("getBoundedProductReviewsPage checks page 1 count and never fetches out-of-range page N", async () => {
    const calls = stubMedusaFetch(() => ({
      body: {
        reviews: [],
        summary: { average: 4.5, count: 10, distribution: [] },
        count: 10,
        offset: 0,
        limit: 6,
      },
    }));
    const { getBoundedProductReviewsPage } = await import("./reviews");

    // 10 reviews / 6 per page => 2 pages. Page 999 must be rejected after reading page 1 only.
    expect(await getBoundedProductReviewsPage("prod_1", "hoodie", 999)).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.searchParams.get("offset")).toBe("0");

    // Page 2 is within range => reads page 1 then page 2 (offset=6).
    const page2 = await getBoundedProductReviewsPage("prod_1", "hoodie", 2);
    expect(page2).not.toBeNull();
    expect(calls.map((c) => c.url.searchParams.get("offset"))).toEqual(["0", "0", "6"]);
  });

  it("readProductRatings calls /store/reviews/ratings directly for sorted unique ids", async () => {
    const calls = stubMedusaFetch(() => ({
      body: {
        ratings: {
          prod_1: { average: 4.5, count: 2 },
          prod_2: { average: 5, count: 1 },
        },
      },
    }));
    const { readProductRatings } = await import("./reviews");
    const result = await readProductRatings(["prod_2", "prod_1", "prod_2"]);
    expect(result).toEqual({
      prod_1: { average: 4.5, count: 2 },
      prod_2: { average: 5, count: 1 },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.pathname).toBe("/store/reviews/ratings");
    const sentIds = [...(calls[0]?.url.searchParams.entries() ?? [])]
      .filter(([key]) => key.startsWith("product_id"))
      .map(([, value]) => value);
    expect(sentIds).toEqual(["prod_1", "prod_2"]);
  });
});
