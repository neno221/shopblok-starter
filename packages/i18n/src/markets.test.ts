import { describe, expect, it } from "vitest";
import marketsJson from "./markets.json";
import { DEFAULT_MARKET_MAP } from "./markets";

describe("markets.json", () => {
  // `@shopblok/medusa-markets` (CommonJS) reads the default market map as JSON, because this
  // package exports raw TypeScript (same pattern as `languages.json`). Keep both identical.
  it("equals DEFAULT_MARKET_MAP key for key and in the same order", () => {
    expect(marketsJson).toEqual(DEFAULT_MARKET_MAP);
    expect(marketsJson.countries.map((country) => country.code)).toEqual(
      DEFAULT_MARKET_MAP.countries.map((country) => country.code),
    );
  });
});
