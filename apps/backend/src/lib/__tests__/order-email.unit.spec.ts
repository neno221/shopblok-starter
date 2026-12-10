import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";

import { POST as createCustomerReturn } from "../../api/store/customers/me/returns/route";
import { currencyFractionDigits, formatAmount, orderSummary, roundCurrency } from "../order-email";

describe("order-email currency rounding (LOG-21)", () => {
  it("resolves ISO 4217 fraction digits with safe 2-digit fallback", () => {
    expect(currencyFractionDigits("usd")).toBe(2);
    expect(currencyFractionDigits("eur")).toBe(2);
    expect(currencyFractionDigits(" jpy ")).toBe(0);
    expect(currencyFractionDigits("kwd")).toBe(3);
    expect(currencyFractionDigits("NOT-A-CURRENCY")).toBe(2);
  });

  it("rounds currency amounts without half-cent drift or negative zero", () => {
    expect(roundCurrency(1.005, 2)).toBe(1.01);
    expect(roundCurrency(1.2345, 3)).toBe(1.235);
    expect(roundCurrency(1234.5, 0)).toBe(1235);
    expect(roundCurrency(1.234, Number.NaN)).toBe(1.23);
    expect(roundCurrency(1.236, Number.POSITIVE_INFINITY)).toBe(1.24);
    expect(Object.is(roundCurrency(-0.001, 2), 0)).toBe(true);
    expect(roundCurrency(Number.NaN, 2)).toBe(0);
    expect(roundCurrency(Number.POSITIVE_INFINITY, 2)).toBe(0);
  });

  it("formats amounts and uses currency digits in the fallback string", () => {
    expect(formatAmount(12.345, "usd", "en-US")).toBe("$12.35");
    expect(formatAmount(1000, "jpy", "en-US")).toBe("¥1,000");
    expect(formatAmount(1.2345, "kwd", "en-US")).toContain("1.235");
    expect(formatAmount(1000, "jpy", "invalid_locale_tag_!!!")).toBe("1000 JPY");
    expect(formatAmount(1.2345, "kwd", "invalid_locale_tag_!!!")).toBe("1.235 KWD");
  });

  it("rounds partial return line totals by currency digits and skips non-positive quantities", async () => {
    const container = {
      resolve: () => ({
        listMarketCountries: async () => [{ time_zone: "UTC" }],
      }),
    } as unknown as MedusaContainer;

    const usdSummary = await orderSummary(
      container,
      {
        id: "order_1",
        display_id: 7,
        locale: "en-US",
        currency_code: "usd",
        created_at: "2026-01-01T12:00:00Z",
        items: [
          { id: "item_1", title: "Cup", quantity: 3, total: 10 },
          { id: "item_2", title: "Saucer", quantity: 2, total: 20 },
          { id: "item_3", title: "Spoon", quantity: 1, total: 5 },
        ],
      },
      {
        only: new Map([
          ["item_1", 1],
          ["item_2", 2],
          ["item_3", 0],
        ]),
        totals: "none",
      },
    );

    expect(usdSummary.lines).toEqual([
      { title: "Cup", quantity: 1, total: "$3.33" },
      { title: "Saucer", quantity: 2, total: "$20.00" },
    ]);

    const jpySummary = await orderSummary(
      container,
      {
        id: "order_2",
        display_id: 8,
        locale: "en-US",
        currency_code: "jpy",
        created_at: "2026-01-01T12:00:00Z",
        items: [{ id: "item_1", title: "Bowl", quantity: 3, total: 100 }],
      },
      {
        only: new Map([["item_1", 1]]),
        totals: "none",
      },
    );

    expect(jpySummary.lines).toEqual([{ title: "Bowl", quantity: 1, total: "¥33" }]);
  });
});

describe("POST /store/customers/me/returns country guard (LOG-21)", () => {
  it("rejects returns when shipping_address.country_code is absent even if a geo zone has no country_code", async () => {
    const graph = jest.fn(async ({ entity }: { entity: string }) => {
      if (entity === "order") {
        return {
          data: [{ id: "order_1", customer_id: "cus_1", shipping_address: null }],
        };
      }
      return {
        data: [
          {
            id: "so_return_null",
            type: { code: "return" },
            rules: [{ attribute: "is_return", value: "true" }],
            service_zone: { geo_zones: [{ country_code: null }] },
          },
        ],
      };
    });

    const req = {
      auth_context: { actor_id: "cus_1" },
      validatedBody: {
        order_id: "order_1",
        items: [{ id: "item_1", quantity: 1 }],
        reason_id: "rr_1",
      },
      scope: { resolve: () => ({ graph }) },
    } as unknown as Parameters<typeof createCustomerReturn>[0];

    const res = {} as Parameters<typeof createCustomerReturn>[1];

    await expect(createCustomerReturn(req, res)).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
    });
    expect(graph).toHaveBeenCalledTimes(1);
  });
});
