import path from "node:path";

import { moduleIntegrationTestRunner } from "@medusajs/test-utils";

import { REVIEWS_MODULE, type ReviewsModuleService } from "../index";
import Review from "../models/review";

jest.setTimeout(120_000);

moduleIntegrationTestRunner<ReviewsModuleService>({
  moduleName: REVIEWS_MODULE,
  moduleModels: [Review],
  resolve: path.resolve(__dirname, ".."),
  pathToMigrations: path.resolve(__dirname, "../migrations"),
  testSuite: ({ service }) => {
    describe("ReviewsModuleService (Postgres + migrations)", () => {
      it("enforces CHECK (rating >= 1 AND rating <= 5) at the database level", async () => {
        for (const badRating of [0, 6]) {
          await expect(
            service.createReviews({
              product_id: "prod_chk",
              customer_id: `cus_chk_${badRating}`,
              rating: badRating,
              title: null,
              body: "Testing rating check constraint in Postgres.",
              language: "en",
              author_name: "Check T.",
              verified_purchase: true,
              status: "pending",
              featured: false,
            }),
          ).rejects.toThrow();
        }
      });

      it("enforces unique active (product_id, customer_id) and allows rewrite after soft delete", async () => {
        const first = await service.createReviews({
          product_id: "prod_uniq",
          customer_id: "cus_uniq",
          rating: 5,
          title: "First",
          body: "First active review for uniqueness check.",
          language: "en",
          author_name: "Uniq T.",
          verified_purchase: true,
          status: "approved",
          featured: false,
        });

        await expect(
          service.createReviews({
            product_id: "prod_uniq",
            customer_id: "cus_uniq",
            rating: 4,
            title: "Duplicate",
            body: "Duplicate active review should fail.",
            language: "en",
            author_name: "Uniq T.",
            verified_purchase: true,
            status: "pending",
            featured: false,
          }),
        ).rejects.toThrow();

        await service.softDeleteReviews([first.id]);

        const second = await service.createReviews({
          product_id: "prod_uniq",
          customer_id: "cus_uniq",
          rating: 4,
          title: "Rewrite",
          body: "Rewritten review after soft deletion.",
          language: "en",
          author_name: "Uniq T.",
          verified_purchase: true,
          status: "pending",
          featured: false,
        });
        expect(second.id).not.toBe(first.id);
      });

      it("times batched ratings(100 productIds) over 5,000 approved reviews under 50 ms (§6 spike)", async () => {
        const productIds = Array.from({ length: 100 }, (_, i) => `prod_spike_${i}`);
        const batchSize = 500;
        const rows = Array.from({ length: 5000 }, (_, idx) => ({
          product_id: productIds[idx % 100]!,
          customer_id: `cus_spike_${idx}`,
          rating: ((Math.floor(idx / 100) + idx) % 5) + 1,
          title: `Title ${idx}`,
          body: `Review body number ${idx} for ratings query timing spike.`,
          language: "en",
          author_name: "Spike R.",
          verified_purchase: true,
          status: "approved" as const,
          featured: idx % 50 === 0,
        }));

        for (let start = 0; start < rows.length; start += batchSize) {
          await service.createReviews(rows.slice(start, start + batchSize));
        }

        // Warm one query, then time 5 runs and report min/median/max.
        await service.ratings(productIds);
        const timingsMs: number[] = [];
        let result: Record<string, { average: number; count: number }> = {};
        for (let run = 0; run < 5; run += 1) {
          const t0 = performance.now();
          result = await service.ratings(productIds);
          timingsMs.push(performance.now() - t0);
        }
        const sorted = [...timingsMs].sort((a, b) => a - b);
        const medianMs = sorted[2]!;
        // eslint-disable-next-line no-console
        console.log(
          `T120 ratings(100 products) over 5,000 reviews: median=${medianMs.toFixed(2)}ms, runs=[${timingsMs.map((t) => t.toFixed(2)).join(", ")}]ms`,
        );

        expect(Object.keys(result)).toHaveLength(100);
        expect(result[productIds[0]!]!).toEqual({ average: 3, count: 50 });
        expect(medianMs).toBeLessThan(50);
      });
    });
  },
});
