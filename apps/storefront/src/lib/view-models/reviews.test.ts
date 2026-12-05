import { pageFixtures } from "@shopblok/fixtures";
import { describe, expect, it } from "vitest";
import { NO_RATINGS, toReview, toReviewsSection, withCardRatings } from "./reviews";

describe("reviews view-models (M8 T122)", () => {
  it("exposes a 5-row zeroed NO_RATINGS summary", () => {
    expect(NO_RATINGS).toEqual({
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
  });

  it("maps PublicReviewDto to Review, preserving language and omitting empty title", () => {
    expect(
      toReview({
        id: "rev_1",
        product_id: "prod_1",
        rating: 5,
        title: "Warm fleece",
        body: "Fits nicely and keeps warmth.",
        language: "de",
        author_name: "Lukas W.",
        verified_purchase: true,
        created_at: "2026-12-01T10:00:00.000Z",
      }),
    ).toEqual({
      id: "rev_1",
      author: "Lukas W.",
      rating: 5,
      title: "Warm fleece",
      body: "Fits nicely and keeps warmth.",
      createdAt: "2026-12-01T10:00:00.000Z",
      verified: true,
      language: "de",
    });

    expect(
      toReview({
        id: "rev_2",
        product_id: "prod_1",
        rating: 4,
        title: null,
        body: "Solid everyday hoodie.",
        language: "en",
        author_name: "Elena K.",
        verified_purchase: true,
        created_at: "2026-12-02T10:00:00.000Z",
      }),
    ).not.toHaveProperty("title");
  });

  it("maps ProductReviewsDto to ReviewsSection with computed pageCount, writeHref, and policy", () => {
    const section = toReviewsSection(
      {
        summary: {
          average: 4.38,
          count: 8,
          distribution: [
            { stars: 5, count: 4 },
            { stars: 4, count: 3 },
            { stars: 3, count: 1 },
            { stars: 2, count: 0 },
            { stars: 1, count: 0 },
          ],
        },
        reviews: [
          {
            id: "rev_1",
            product_id: "prod_1",
            rating: 5,
            title: "Great",
            body: "Warm and well-made hoodie.",
            language: "en",
            author_name: "Elena K.",
            verified_purchase: true,
            created_at: "2026-12-01T10:00:00.000Z",
          },
        ],
        count: 8,
        offset: 0,
        limit: 6,
      },
      1,
      {
        writeHref: "/us/products/demo-heritage-hoodie/review",
        policy: { href: "/us/how-we-check-reviews" },
      },
    );
    expect(section.page).toEqual({ page: 1, pageCount: 2 });
    expect(section.writeHref).toBe("/us/products/demo-heritage-hoodie/review");
    expect(section.policy).toEqual({ href: "/us/how-we-check-reviews" });
  });

  it("attaches batched ratings only when count > 0", () => {
    const cards = pageFixtures.en.productListing.results.grid.products.slice(0, 2);
    const [first, second] = cards;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    const rated = withCardRatings(cards, {
      [first!.id]: { average: 4.5, count: 8 },
      [second!.id]: { average: 0, count: 0 },
    });
    expect(rated[0]?.rating).toEqual({ average: 4.5, count: 8 });
    expect(rated[1]?.rating).toBe(second?.rating);
  });
});
