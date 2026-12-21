import { MedusaError } from "@medusajs/framework/utils";

import { isUniqueViolation } from "../db-errors";

describe("isUniqueViolation", () => {
  it("accepts Postgres' code and both MedusaError shapes", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation(new MedusaError(MedusaError.Types.DUPLICATE_ERROR, "dup"))).toBe(true);
    // What Medusa's error mapper makes of a 23505: no `code`.
    expect(
      isUniqueViolation(
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Review with product_id: prod_1, customer_id: cus_1, already exists.",
        ),
      ),
    ).toBe(true);
  });

  it("refuses other errors", () => {
    expect(
      isUniqueViolation(new MedusaError(MedusaError.Types.INVALID_DATA, "Wishlist limit reached.")),
    ).toBe(false);
    expect(
      isUniqueViolation(new MedusaError(MedusaError.Types.CONFLICT, "Item already exists.")),
    ).toBe(false);
    expect(isUniqueViolation(new Error("Product already exists."))).toBe(false);
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
