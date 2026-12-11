import marketsJson from "@shopblok/i18n/markets.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { markets } from "./markets";

describe("@shopblok/fixtures/markets", () => {
  // The fixtures re-export must stay identical to the canonical `@shopblok/i18n/markets.json`
  // map that the backend seed and storefront fallback share (ARCH-02).
  it("equals the canonical @shopblok/i18n/markets.json map", () => {
    expect(marketsJson).toEqual(markets);
    expect(marketsJson.countries.map((country) => country.code)).toEqual(
      markets.countries.map((country) => country.code),
    );
  });
});
