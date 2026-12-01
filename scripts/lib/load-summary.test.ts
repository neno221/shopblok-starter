import { describe, expect, it } from "vitest";
import { quantile, summarise } from "./load-summary.ts";

describe("quantile", () => {
  it("is nearest-rank, and 0 for nothing", () => {
    expect(quantile([], 0.5)).toBe(0);
    expect(quantile([5], 0.95)).toBe(5);
    expect(quantile([4, 1, 3, 2], 0.5)).toBe(2);
    expect(
      quantile(
        [...Array(100).keys()].map((n) => n + 1),
        0.95,
      ),
    ).toBe(95);
  });
});

describe("summarise", () => {
  it("counts the statuses (a failed request as error), the times and the connections", () => {
    const summary = summarise(
      [
        { status: 200, ms: 10 },
        { status: 200, ms: 30 },
        { status: 500, ms: 20 },
        { status: 0, ms: 5000 },
      ],
      [2, 4, 3],
    );
    expect(summary).toEqual({
      requests: 4,
      byStatus: { "200": 2, "500": 1, error: 1 },
      p50Ms: 20,
      p95Ms: 5000,
      maxMs: 5000,
      connections: { samples: 3, min: 2, max: 4, mean: 3 },
    });
  });

  it("gives zeros for an empty run", () => {
    expect(summarise([], [])).toMatchObject({
      requests: 0,
      p50Ms: 0,
      maxMs: 0,
      connections: { samples: 0, min: 0, max: 0, mean: 0 },
    });
  });
});
