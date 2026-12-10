import { describe, expect, it } from "vitest";
import { cachedIntl } from "./intl-cache";

describe("cachedIntl (SEC-21)", () => {
  it("evicts the least recently used entry beyond 256 keys and refreshes on hit", () => {
    const cache = new Map<string, number>();
    let built = 0;

    for (let i = 0; i < 256; i++) {
      cachedIntl(
        cache,
        `k${i}`,
        () => {
          built++;
          return i;
        },
        () => -1,
      );
    }
    expect(cache.size).toBe(256);
    // Touch k0 so k1 becomes oldest.
    expect(
      cachedIntl(
        cache,
        "k0",
        () => -1,
        () => -1,
      ),
    ).toBe(0);

    // Insert k256 -> k1 is evicted, k0 remains.
    cachedIntl(
      cache,
      "k256",
      () => 256,
      () => -1,
    );
    expect(cache.size).toBe(256);
    expect(cache.has("k0")).toBe(true);
    expect(cache.has("k1")).toBe(false);
    expect(cache.has("k256")).toBe(true);
    expect(built).toBe(256);
  });

  it("uses fallback when build throws RangeError, and rethrows other errors", () => {
    const cache = new Map<string, string>();
    expect(
      cachedIntl(
        cache,
        "bad-locale",
        () => {
          throw new RangeError("bad locale");
        },
        () => "en-fallback",
      ),
    ).toBe("en-fallback");

    expect(() =>
      cachedIntl(
        cache,
        "other",
        () => {
          throw new TypeError("boom");
        },
        () => "en-fallback",
      ),
    ).toThrow(TypeError);
  });
});
