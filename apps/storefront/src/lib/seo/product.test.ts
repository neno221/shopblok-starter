import { pageFixtures } from "@shopblok/fixtures";
import { describe, expect, it, vi } from "vitest";
import { jsonLdText, metaDescription, productJsonLd, shareableImage, siteBase } from "./product";

const detail = pageFixtures.en.productDetail.buyBox.product;
const base = new URL("https://shop.example");

describe("the product page's SEO (T49, SPEC §12)", () => {
  it("is a Product with one Offer per variant, and the breadcrumbs, with absolute URLs", () => {
    const data = productJsonLd(detail, base) as unknown as {
      "@graph": Record<string, unknown>[];
    };
    const [product, trail] = data["@graph"] as [
      {
        name: string;
        url: string;
        offers: { url: string; priceCurrency: string }[];
      },
      { itemListElement: { position: number; item: string; name: string }[] },
    ];
    expect(product.name).toBe(detail.title);
    expect(product.url).toBe(`https://shop.example${detail.href}`);
    expect(product.offers).toHaveLength(detail.variants.length);
    expect(product.offers[0]?.url).toMatch(/\?variant=/);
    expect(trail.itemListElement.at(-1)).toMatchObject({
      position: detail.breadcrumbs.length + 1,
      name: detail.title,
    });
  });

  it("escapes < so a product text cannot close the script element", () => {
    const data = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: "</script><script>alert(1)</script>",
    } as const;
    const text = jsonLdText(data);
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual(data);
  });

  it("shares only fetchable pictures, and cuts a long description at a word", () => {
    expect(shareableImage("/img.jpg", base)).toBe("https://shop.example/img.jpg");
    expect(shareableImage("data:image/svg+xml,x", base)).toBeUndefined();
    expect(shareableImage("//evil.example/x.jpg", base)).toBeUndefined();
    const long = metaDescription(`${"word ".repeat(60)}end`);
    expect(long.length).toBeLessThanOrEqual(160);
    expect(long.endsWith("…")).toBe(true);
    expect(metaDescription("  short\n text ")).toBe("short text");
  });

  it("takes the base from NEXT_PUBLIC_BASE_URL, or the local one", () => {
    expect(siteBase({ NEXT_PUBLIC_BASE_URL: "https://shop.example" }).origin).toBe(
      "https://shop.example",
    );
    expect(siteBase({}).origin).toBe("http://localhost:8000");
  });

  it("throws for a value that is not a URL, and says so in production without one", () => {
    expect(() => siteBase({ NEXT_PUBLIC_BASE_URL: "shop.example" })).toThrow(
      'NEXT_PUBLIC_BASE_URL is "shop.example", which is not a URL',
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(siteBase({ NODE_ENV: "production" }).origin).toBe("http://localhost:8000");
    siteBase({ NODE_ENV: "production" });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toContain("NEXT_PUBLIC_BASE_URL is not set");
    error.mockRestore();
  });

  it("emits AggregateRating (1 decimal matching the UI) and Review[] only when count > 0 (M8 D161)", () => {
    const sampleReviews = {
      ...pageFixtures.en.productDetail.reviews!,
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
    };
    const withReviews = productJsonLd(detail, base, {}, sampleReviews) as unknown as {
      "@graph": [
        {
          aggregateRating?: Record<string, unknown>;
          review?: Record<string, unknown>[];
        },
      ];
    };
    expect(withReviews["@graph"][0].aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.4,
      reviewCount: 8,
      bestRating: 5,
      worstRating: 1,
    });
    expect(withReviews["@graph"][0].review).toHaveLength(sampleReviews.reviews.length);
    expect(withReviews["@graph"][0].review?.[0]).toMatchObject({
      "@type": "Review",
      author: { "@type": "Person", name: sampleReviews.reviews[0]?.author },
      datePublished: sampleReviews.reviews[0]?.createdAt,
      reviewRating: {
        "@type": "Rating",
        ratingValue: sampleReviews.reviews[0]?.rating,
        bestRating: 5,
        worstRating: 1,
      },
      reviewBody: sampleReviews.reviews[0]?.body,
    });

    const zeroReviews = productJsonLd(
      detail,
      base,
      {},
      {
        summary: {
          average: 0,
          count: 0,
          distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0 })),
        },
        reviews: [],
        page: { page: 1, pageCount: 1 },
      },
    ) as unknown as { "@graph": [Record<string, unknown>] };
    expect(zeroReviews["@graph"][0]["aggregateRating"]).toBeUndefined();
    expect(zeroReviews["@graph"][0]["review"]).toBeUndefined();

    // Binary `(4.35).toFixed(1)` gives "4.3", while RatingSummary's Intl formatter gives "4.4".
    const midpointReviews = {
      ...sampleReviews,
      summary: { ...sampleReviews.summary, average: 4.35 },
    };
    const midpoint = productJsonLd(detail, base, {}, midpointReviews) as unknown as {
      "@graph": [{ aggregateRating?: Record<string, unknown> }];
    };
    expect(midpoint["@graph"][0].aggregateRating?.["ratingValue"]).toBe(4.4);
  });
});
