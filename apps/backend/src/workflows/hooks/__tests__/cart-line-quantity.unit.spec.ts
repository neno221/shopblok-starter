import { MedusaError } from "@medusajs/framework/utils";

jest.mock("@medusajs/medusa/core-flows", () => ({
  createCartWorkflow: { hooks: { validate: jest.fn() } },
  addToCartWorkflow: { hooks: { validate: jest.fn() } },
  updateLineItemInCartWorkflow: { hooks: { validate: jest.fn() } },
}));

import {
  assertAddQuantitiesWithinCap,
  assertUpdateQuantityWithinCap,
  MAX_LINE_QUANTITY,
  quantityOf,
} from "../cart-line-quantity";

describe("cart line quantity cap validation (M9 LOG-16)", () => {
  it("parses numbers, trimmed numeric strings, and BigNumber-like { numeric } while rejecting non-numeric coercions", () => {
    expect(quantityOf(0)).toBe(0);
    expect(quantityOf(42)).toBe(42);
    expect(quantityOf(" 15 ")).toBe(15);
    expect(quantityOf({ numeric: 50 })).toBe(50);
    expect(quantityOf({ numeric: " 12 " })).toBe(12);

    for (const invalid of [
      null,
      undefined,
      true,
      false,
      "",
      "   ",
      [],
      [5],
      {},
      { numeric: null },
      { numeric: true },
      { numeric: "" },
      { numeric: "   " },
    ]) {
      expect(quantityOf(invalid)).toBeNaN();
    }
  });

  it("allows valid adds up to MAX_LINE_QUANTITY and rejects anything past 99", () => {
    expect(() =>
      assertAddQuantitiesWithinCap(
        [{ id: "li_1", variant_id: "var_1", quantity: 50 }],
        [{ variant_id: "var_1", quantity: 49 }],
      ),
    ).not.toThrow();

    expect(() =>
      assertAddQuantitiesWithinCap(
        [{ id: "li_1", variant_id: "var_1", quantity: { numeric: 50 } }],
        [{ variant_id: "var_1", quantity: 50 }],
      ),
    ).toThrow(MedusaError);
  });

  it("accumulates repeated incoming entries for the same variant within one request", () => {
    expect(() =>
      assertAddQuantitiesWithinCap(
        [],
        [
          { variant_id: "var_1", quantity: 60 },
          { variant_id: "var_1", quantity: 40 },
        ],
      ),
    ).toThrow(MedusaError);

    expect(() =>
      assertAddQuantitiesWithinCap(
        [],
        [
          { variant_id: "var_1", quantity: MAX_LINE_QUANTITY },
          { variant_id: "var_2", quantity: MAX_LINE_QUANTITY },
        ],
      ),
    ).not.toThrow();
  });

  it("rejects non-integer, zero, negative, or out-of-range add quantities", () => {
    for (const quantity of [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      100,
      true,
      "",
      [1],
      {},
    ]) {
      expect(() => assertAddQuantitiesWithinCap([], [{ variant_id: "var_1", quantity }])).toThrow(
        MedusaError,
      );
    }
  });

  it("enforces MAX_LINE_QUANTITY on line item updates while allowing 0 (removal) and undefined", () => {
    const existing = [
      { id: "li_1", variant_id: "var_1", quantity: 10 },
      { id: "li_2", variant_id: "var_2", quantity: 20 },
    ];
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", undefined)).not.toThrow();
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", 0)).not.toThrow();
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", 99)).not.toThrow();
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", 100)).toThrow(MedusaError);
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", -1)).toThrow(MedusaError);
    expect(() => assertUpdateQuantityWithinCap(existing, "li_1", 2.5)).toThrow(MedusaError);
    for (const invalid of [null, true, false, "", [], {}]) {
      expect(() => assertUpdateQuantityWithinCap(existing, "li_1", invalid)).toThrow(MedusaError);
    }

    // Multiple lines of the same variant stay capped collectively at 99.
    const split = [
      { id: "li_1", variant_id: "var_1", quantity: 40 },
      { id: "li_2", variant_id: "var_1", quantity: 30 },
    ];
    expect(() => assertUpdateQuantityWithinCap(split, "li_1", 69)).not.toThrow();
    expect(() => assertUpdateQuantityWithinCap(split, "li_1", 70)).toThrow(MedusaError);
  });
});
