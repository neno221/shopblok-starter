import {
  buildRatingSummary,
  defaultReviewLanguage,
  formatAuthorName,
  hasCustomerPurchasedProduct,
  hasPurchasedProduct,
  listVisiblePublishedProductIds,
  normalizeReviewLanguage,
  roundRatingAverage,
  shouldEmitReviewChanged,
  toOwnReview,
  toPublicReview,
  type GraphQuery,
} from "../reviews";

describe("reviews helpers (M8 D158, D159)", () => {
  describe("formatAuthorName", () => {
    it("formats First L. without falling back to email", () => {
      expect(formatAuthorName("Maria", "Katsou")).toBe("Maria K.");
      expect(formatAuthorName("  lukas ", " weber ")).toBe("lukas W.");
      expect(formatAuthorName("Elena", null)).toBe("Elena");
      expect(formatAuthorName(null, "Weber")).toBe("Customer");
      expect(formatAuthorName("", "")).toBe("Customer");
    });
  });

  describe("language normalization", () => {
    const locales = ["en-US", "el-GR", "de-DE", "fr-FR"];

    it("accepts 2-letter ISO codes matching the store locales", () => {
      expect(normalizeReviewLanguage("EN", locales)).toBe("en");
      expect(normalizeReviewLanguage("el", locales)).toBe("el");
      expect(normalizeReviewLanguage(" de ", locales)).toBe("de");
      expect(normalizeReviewLanguage("fr", locales)).toBe("fr");
    });

    it("rejects unsupported or non-2-letter codes", () => {
      expect(normalizeReviewLanguage("es", locales)).toBeUndefined();
      expect(normalizeReviewLanguage("en-US", locales)).toBeUndefined();
      expect(normalizeReviewLanguage("", locales)).toBeUndefined();
    });

    it("falls back cleanly from request locale to store default", () => {
      expect(defaultReviewLanguage("de-DE", locales)).toBe("de");
      expect(defaultReviewLanguage("es-ES", locales)).toBe("en");
      expect(defaultReviewLanguage(undefined, locales)).toBe("en");
    });
  });

  describe("buildRatingSummary", () => {
    it("always returns a 5-row distribution from 5 to 1 and rounds average to 2 decimals", () => {
      expect(buildRatingSummary(new Map())).toEqual({
        average: 0,
        count: 0,
        distribution: [
          { stars: 5, count: 0 },
          { stars: 4, count: 0 },
          { stars: 3, count: 0 },
          { stars: 2, count: 0 },
          { stars: 1, count: 0 },
        ],
      });

      const summary = buildRatingSummary(
        new Map([
          [5, 2],
          [4, 1],
        ]),
      );
      expect(summary.count).toBe(3);
      expect(summary.average).toBe(4.67);
      expect(summary.distribution).toEqual([
        { stars: 5, count: 2 },
        { stars: 4, count: 1 },
        { stars: 3, count: 0 },
        { stars: 2, count: 0 },
        { stars: 1, count: 0 },
      ]);
      expect(roundRatingAverage(14, 3)).toBe(4.67);
    });
  });

  describe("hasPurchasedProduct", () => {
    const variants = new Set(["var_1", "var_2"]);

    it("requires a non-canceled, non-draft order holding the product or one of its variants", () => {
      expect(hasPurchasedProduct([], "prod_1", variants)).toBe(false);
      expect(
        hasPurchasedProduct(
          [{ status: "canceled", items: [{ product_id: "prod_1", variant_id: "var_1" }] }],
          "prod_1",
          variants,
        ),
      ).toBe(false);
      expect(
        hasPurchasedProduct(
          [
            {
              status: "completed",
              canceled_at: "2026-12-01T00:00:00Z",
              items: [{ product_id: "prod_1" }],
            },
          ],
          "prod_1",
          variants,
        ),
      ).toBe(false);
      expect(
        hasPurchasedProduct(
          [{ status: "draft", is_draft_order: true, items: [{ product_id: "prod_1" }] }],
          "prod_1",
          variants,
        ),
      ).toBe(false);
      expect(
        hasPurchasedProduct(
          [{ status: "pending", is_draft_order: false, items: [{ variant_id: "var_2" }] }],
          "prod_1",
          variants,
        ),
      ).toBe(true);
    });
  });

  describe("projections never include PII", () => {
    const row = {
      id: "rev_1",
      product_id: "prod_1",
      customer_id: "cus_secret",
      email: "secret@example.com",
      rating: 5,
      title: "Great",
      body: "Very comfortable and well made.",
      language: "en",
      author_name: "Maria K.",
      verified_purchase: true,
      status: "pending" as const,
      featured: false,
      created_at: new Date("2026-12-05T10:00:00.000Z"),
    };

    it("strips customer_id and email from both public and own projections", () => {
      const pub = toPublicReview(row);
      expect(pub).not.toHaveProperty("customer_id");
      expect(pub).not.toHaveProperty("email");
      expect(pub).not.toHaveProperty("status");

      const own = toOwnReview(row);
      expect(own).not.toHaveProperty("customer_id");
      expect(own).not.toHaveProperty("email");
      expect(own.status).toBe("pending");
    });
  });

  describe("shouldEmitReviewChanged", () => {
    it("emits only when storefront-visible state changes", () => {
      expect(
        shouldEmitReviewChanged(
          { status: "pending", featured: false },
          { status: "rejected", featured: false },
        ),
      ).toBe(false);
      expect(
        shouldEmitReviewChanged(
          { status: "pending", featured: false },
          { status: "pending", featured: true },
        ),
      ).toBe(false);
      expect(
        shouldEmitReviewChanged(
          { status: "pending", featured: false },
          { status: "approved", featured: false },
        ),
      ).toBe(true);
      expect(
        shouldEmitReviewChanged(
          { status: "approved", featured: false },
          { status: "rejected", featured: false },
        ),
      ).toBe(true);
      expect(
        shouldEmitReviewChanged(
          { status: "approved", featured: false },
          { status: "approved", featured: true },
        ),
      ).toBe(true);
      expect(
        shouldEmitReviewChanged(
          { status: "approved", featured: true },
          { status: "approved", featured: true },
        ),
      ).toBe(false);
    });
  });

  describe("paginated query.graph helpers", () => {
    it("paginates orders beyond 100 rows in hasCustomerPurchasedProduct", async () => {
      const page0 = Array.from({ length: 100 }, () => ({
        status: "completed",
        items: [{ product_id: "prod_other" }],
      }));
      const page1 = [{ status: "completed", items: [{ product_id: "prod_target" }] }];
      const calls: number[] = [];
      const query: GraphQuery = {
        graph: async (input) => {
          const skip = input.pagination?.skip ?? 0;
          calls.push(skip);
          return { data: skip === 0 ? page0 : page1 };
        },
      };

      expect(await hasCustomerPurchasedProduct(query, "cus_1", "prod_target")).toBe(true);
      expect(calls).toEqual([0, 100]);
    });

    it("paginates published products and filters by sales channel in listVisiblePublishedProductIds", async () => {
      const page0 = Array.from({ length: 100 }, (_, idx) => ({
        id: `prod_${idx}`,
        status: "published",
        sales_channels: [{ id: idx === 0 ? "sc_keep" : "sc_other" }],
      }));
      const page1 = [
        {
          id: "prod_tail",
          status: "published",
          sales_channels: [{ id: "sc_keep" }],
        },
      ];
      const calls: number[] = [];
      const query: GraphQuery = {
        graph: async (input) => {
          const skip = input.pagination?.skip ?? 0;
          calls.push(skip);
          return { data: skip === 0 ? page0 : page1 };
        },
      };

      const ids = await listVisiblePublishedProductIds(query, { channelIds: ["sc_keep"] });
      expect(ids).toEqual(["prod_0", "prod_tail"]);
      expect(calls).toEqual([0, 100]);
    });
  });
});
