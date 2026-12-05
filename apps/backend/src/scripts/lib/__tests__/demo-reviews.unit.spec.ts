import { DEMO_PRODUCTS } from "../demo-catalog";
import { DEMO_REVIEWERS, DEMO_REVIEWS } from "../demo-reviews";

describe("demo reviews seed data (M8 T120)", () => {
  it("references valid demo reviewers and products, 0-12 per product", () => {
    const reviewers = new Set(DEMO_REVIEWERS.map((r) => r.email));
    const products = new Set(DEMO_PRODUCTS.map((p) => p.handle));
    const pairs = new Set<string>();
    const countsByProduct = new Map<string, number>();
    const approvedByProduct = new Map<string, number>();

    for (const review of DEMO_REVIEWS) {
      expect(reviewers.has(review.reviewerEmail)).toBe(true);
      expect(products.has(review.productHandle)).toBe(true);
      expect(review.rating).toBeGreaterThanOrEqual(1);
      expect(review.rating).toBeLessThanOrEqual(5);
      expect(review.body.length).toBeGreaterThanOrEqual(20);

      const pair = `${review.productHandle}|${review.reviewerEmail}`;
      expect(pairs.has(pair)).toBe(false);
      pairs.add(pair);

      countsByProduct.set(
        review.productHandle,
        (countsByProduct.get(review.productHandle) ?? 0) + 1,
      );
      if (review.status === "approved") {
        approvedByProduct.set(
          review.productHandle,
          (approvedByProduct.get(review.productHandle) ?? 0) + 1,
        );
      }
    }

    for (const handle of products) {
      const total = countsByProduct.get(handle) ?? 0;
      expect(total).toBeGreaterThanOrEqual(0);
      expect(total).toBeLessThanOrEqual(12);
    }

    // Named products for T122 e2e tests (page 2 and empty state).
    expect(approvedByProduct.get("demo-heritage-hoodie")).toBeGreaterThanOrEqual(7);
    expect(countsByProduct.get("demo-dotted-notebook") ?? 0).toBe(0);

    // Moderation & language coverage.
    expect(DEMO_REVIEWS.some((r) => r.status === "pending")).toBe(true);
    expect(DEMO_REVIEWS.some((r) => r.status === "rejected")).toBe(true);
    for (const lang of ["en", "el", "de", "fr"] as const) {
      expect(
        DEMO_REVIEWS.some((r) => r.status === "approved" && r.featured && r.language === lang),
      ).toBe(true);
    }
  });
});
