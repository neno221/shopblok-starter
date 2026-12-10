import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketContext } from "../market-context";
import type { CartDto } from "../medusa/cart";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), updateTag }));

// M6 T102 (D120): the express rail's actions. The Medusa modules and the market are stand-ins, as
// in `checkout-handlers.test.ts`: these tests are about what each wallet event checks and what it
// writes to the cart, in which order. Stripe's own part is the live spec's (`stripe-express.spec.ts`).
const createExpressCart = vi.fn();
const getCart = vi.fn();
const moveCart = vi.fn();
const setEmail = vi.fn();
const setAddresses = vi.fn();
const setShippingMethod = vi.fn();
const keepPaymentToken = vi.fn();
const ensurePaymentSession = vi.fn();
const prepareCompletion = vi.fn();
const keepExpressBefore = vi.fn();
const restoreExpressBefore = vi.fn();
vi.mock("../medusa/cart", () => ({
  createExpressCart,
  keepExpressBefore,
  restoreExpressBefore,
  getCart,
  moveCart,
  setEmail,
  setAddresses,
  setShippingMethod,
  keepPaymentToken,
  ensurePaymentSession,
  prepareCompletion,
  initiatePayment: vi.fn(),
  completeCart: vi.fn(),
}));
const removeExpressCartId = vi.fn();
vi.mock("../medusa/cookies", () => ({ setReceipt: vi.fn(), removeExpressCartId }));
const listShippingOptions = vi.fn();
vi.mock("../medusa/fulfillment", () => ({ listShippingOptions }));
const listPaymentProviders = vi.fn();
const stripePublishableKey = vi.fn(() => "pk_test_x" as string | null);
vi.mock("../medusa/payment", () => ({
  listPaymentProviders,
  stripePublishableKey,
  SYSTEM_PAYMENT_PROVIDER: "pp_system_default",
  STRIPE_PAYMENT_PROVIDER: "pp_stripe_stripe",
  paysWithStripe: (providers: readonly string[], total: number) =>
    providers.includes("pp_stripe_stripe") && total > 0,
}));
const consumeLimit = vi.fn();
vi.mock("../security/rate-limit", () => ({ consumeLimit }));
const getMarketContext = vi.fn();
vi.mock("../market-context", () => ({ getMarketContext }));
vi.mock("../markets", () => ({ mailTarget: () => ({ market: "/de/en", language: "en" }) }));

const {
  expressAddressAction,
  expressCancelAction,
  expressConfirmAction,
  expressRateAction,
  expressRestoreAction,
  expressStartAction,
  expressTotalAction,
  splitName,
} = await import("./checkout-express");

const eur = (amount: number) => ({ amount, currencyCode: "eur" });
const cart: CartDto = {
  id: "cart_1",
  regionId: "reg_eu",
  locale: "en-US",
  currencyCode: "eur",
  email: null,
  lines: [{ id: "cali_mug" } as CartDto["lines"][number]],
  itemCount: 1,
  subtotal: eur(20),
  discountTotal: eur(0),
  shippingTotal: null,
  taxTotal: eur(0),
  total: eur(20),
  promoCodes: [],
  shippingMethodIds: [],
  hasShippingAddress: false,
  shippingAddress: null,
  shippingMethod: null,
  paymentProviderId: null,
  paymentToken: null,
  paymentPreview: null,
  savedMethod: null,
  paymentSave: false,
  customerId: null,
  access: "guest",
  completed: false,
};
/** The cart once an option is set: its price in the total. */
const shipped = (option: string, price: number): CartDto => ({
  ...cart,
  shippingMethod: { optionId: option, name: option, amount: eur(price) },
  total: eur(20 + price),
});

const context = {
  market: { key: "en-de", htmlLang: "en", medusaLocale: "en-US" },
  region: { id: "reg_eu", name: "Europe", currencyCode: "eur", countries: ["de", "fr"] },
} as unknown as MarketContext;

const OPTIONS = [
  { id: "so_pickup", name: "Pickup", price: eur(0), pickup: true },
  { id: "so_standard", name: "Standard", price: eur(5), pickup: false },
  { id: "so_express", name: "Express", price: eur(12), pickup: false },
  { id: "so_calculated", name: "Courier", price: null, pickup: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  getMarketContext.mockResolvedValue(context);
  getCart.mockResolvedValue(cart);
  createExpressCart.mockResolvedValue({ ...cart, id: "cart_express" });
  moveCart.mockResolvedValue(cart);
  listShippingOptions.mockResolvedValue(OPTIONS);
  listPaymentProviders.mockResolvedValue(["pp_stripe_stripe", "pp_system_default"]);
  stripePublishableKey.mockReturnValue("pk_test_x");
  consumeLimit.mockResolvedValue({ allowed: true });
  setShippingMethod.mockImplementation(async (id: string) =>
    shipped(id, id === "so_express" ? 12 : 5),
  );
  ensurePaymentSession.mockResolvedValue({ clientSecret: "pi_1_secret_x", intentId: "pi_1" });
});

describe("expressAddressAction (the wallet's address)", () => {
  const address = { market: "en-de", countryCode: "DE", postalCode: "10115", city: "Berlin" };

  it("refuses a country outside the region and writes nothing to the cart", async () => {
    expect(await expressAddressAction({ ...address, countryCode: "US" })).toEqual({
      ok: false,
      errors: { countryCode: "invalid" },
    });
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(setAddresses).not.toHaveBeenCalled();
    expect(setShippingMethod).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("keeps the cart's own address and option before the wallet's: fresh on the sheet's first event", async () => {
    const order: string[] = [];
    keepExpressBefore.mockImplementation(async () => void order.push("keepExpressBefore"));
    setAddresses.mockImplementation(async () => void order.push("setAddresses"));
    await expressAddressAction({ ...address, fresh: true });
    expect(keepExpressBefore).toHaveBeenCalledWith(true, "en-US");
    expect(order).toEqual(["keepExpressBefore", "setAddresses"]);
    await expressAddressAction(address);
    expect(keepExpressBefore).toHaveBeenLastCalledWith(false, "en-US");
  });

  it("keeps the partial address without a name or a street, and answers the deliverable options", async () => {
    const answer = await expressAddressAction(address);
    expect(setAddresses).toHaveBeenCalledWith(
      {
        first_name: "",
        last_name: "",
        address_1: "",
        city: "Berlin",
        postal_code: "10115",
        country_code: "de",
      },
      undefined,
      "en-US",
      "visitor",
    );
    // A pickup point and an option without a price are not a wallet's; the first is set.
    expect(answer).toEqual({
      ok: true,
      data: {
        rates: [
          { id: "so_standard", name: "Standard", amount: 5 },
          { id: "so_express", name: "Express", amount: 12 },
        ],
        total: 25,
        currency: "eur",
      },
    });
    expect(setShippingMethod).toHaveBeenCalledWith("so_standard", "en-US", "visitor");
    expect(updateTag).toHaveBeenCalledWith("cart");
  });

  it("puts the cart's own option first and keeps it", async () => {
    moveCart.mockResolvedValue(shipped("so_express", 12));
    const answer = await expressAddressAction(address);
    expect(answer.ok && answer.data.rates.map((rate) => rate.id)).toEqual([
      "so_express",
      "so_standard",
    ]);
    expect(setShippingMethod).toHaveBeenCalledWith("so_express", "en-US", "visitor");
  });

  it("refuses an address no option delivers to", async () => {
    listShippingOptions.mockResolvedValue([OPTIONS[0]]);
    expect(await expressAddressAction(address)).toEqual({
      ok: false,
      errors: { shippingOption: "invalid" },
    });
    expect(setShippingMethod).not.toHaveBeenCalled();
  });

  it("answers not-found without a cart", async () => {
    getCart.mockResolvedValue(null);
    expect(await expressAddressAction(address)).toMatchObject({ ok: false, form: "not-found" });
  });
});

describe("expressRateAction (the wallet's shipping option)", () => {
  it("sets one of the cart's options and answers the total", async () => {
    expect(await expressRateAction({ market: "en-de", shippingOption: "so_express" })).toEqual({
      ok: true,
      data: { total: 32, currency: "eur" },
    });
    expect(setShippingMethod).toHaveBeenCalledWith("so_express", "en-US", "visitor");
  });

  it("refuses an option that is not the cart's, or a pickup point", async () => {
    for (const shippingOption of ["so_other", "so_pickup"])
      expect(await expressRateAction({ market: "en-de", shippingOption })).toEqual({
        ok: false,
        errors: { shippingOption: "invalid" },
      });
    expect(setShippingMethod).not.toHaveBeenCalled();
  });
});

describe("splitName", () => {
  it("takes the last word as the last name", () => {
    expect(splitName("  Anna Maria  Papas ")).toEqual({
      firstName: "Anna Maria",
      lastName: "Papas",
    });
  });

  it("uses a one-word name for both", () => {
    expect(splitName("Cher")).toEqual({ firstName: "Cher", lastName: "Cher" });
  });
});

describe("expressConfirmAction (the wallet's payment)", () => {
  const payment = {
    market: "en-de",
    email: "Probe@Example.com",
    name: "Anna Papas",
    countryCode: "DE",
    address1: "1 Main St",
    city: "Berlin",
    postalCode: "10115",
    shippingOption: "so_standard",
    confirmationToken: "ctoken_1",
    amount: 2500,
  };

  it("writes address, shipping, then email after total matches, keeps token last and answers session (M9 LOG-11)", async () => {
    const order: string[] = [];
    keepExpressBefore.mockImplementationOnce(async () => void order.push("keepExpressBefore"));
    listShippingOptions.mockImplementationOnce(async () => {
      order.push("listShippingOptions");
      return OPTIONS;
    });
    for (const [name, mock] of Object.entries({
      setAddresses,
      setShippingMethod,
      setEmail,
      keepPaymentToken,
      prepareCompletion,
      ensurePaymentSession,
    }))
      mock.mockImplementationOnce(async (...args: unknown[]) => {
        order.push(name);
        if (name === "setShippingMethod") return shipped(args[0] as string, 5);
        if (name === "ensurePaymentSession")
          return { clientSecret: "pi_1_secret_x", intentId: "pi_1" };
        return undefined;
      });
    expect(await expressConfirmAction(payment)).toEqual({
      ok: true,
      data: { clientSecret: "pi_1_secret_x", intentId: "pi_1" },
    });
    expect(order).toEqual([
      "keepExpressBefore",
      "setAddresses",
      "listShippingOptions",
      "setShippingMethod",
      "setEmail",
      "keepPaymentToken",
      "prepareCompletion",
      "ensurePaymentSession",
    ]);
    expect(keepExpressBefore).toHaveBeenCalledWith(false, "en-US");
    expect(setEmail).toHaveBeenCalledWith("probe@example.com", "en-US", "visitor");
    expect(setAddresses).toHaveBeenCalledWith(
      expect.objectContaining({
        first_name: "Anna",
        last_name: "Papas",
        address_1: "1 Main St",
        country_code: "de",
      }),
      undefined,
      "en-US",
      "visitor",
    );
    expect(keepPaymentToken).toHaveBeenCalledWith("ctoken_1", "en-US", "visitor");
    expect(ensurePaymentSession).toHaveBeenCalledWith("pp_stripe_stripe", "en-US", {}, "visitor");
    expect(prepareCompletion).toHaveBeenCalledWith(
      "en-US",
      {
        market: "/de/en",
        language: "en",
        key: "en-de",
      },
      "visitor",
    );
  });

  it("defers total > 0 check until after shipping recalculation (100% item promo + paid shipping, M9 LOG-11)", async () => {
    const zeroBeforeShipping = { ...cart, total: eur(0) };
    getCart.mockResolvedValueOnce(zeroBeforeShipping);
    moveCart.mockResolvedValueOnce(zeroBeforeShipping);
    setShippingMethod.mockResolvedValueOnce({
      ...zeroBeforeShipping,
      shippingMethod: { optionId: "so_standard", name: "Standard", amount: eur(5) },
      total: eur(5),
    });
    expect(await expressConfirmAction({ ...payment, amount: 500 })).toEqual({
      ok: true,
      data: { clientSecret: "pi_1_secret_x", intentId: "pi_1" },
    });
    expect(setEmail).toHaveBeenCalledWith("probe@example.com", "en-US", "visitor");
  });

  it("refuses an address outside the region and writes nothing", async () => {
    expect(await expressConfirmAction({ ...payment, countryCode: "US" })).toEqual({
      ok: false,
      errors: { countryCode: "invalid" },
    });
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(setEmail).not.toHaveBeenCalled();
    expect(setAddresses).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
  });

  it("refuses an address its country's format refuses (no street)", async () => {
    const { address1: _street, ...noStreet } = payment;
    expect(await expressConfirmAction(noStreet)).toEqual({
      ok: false,
      errors: { address1: "required" },
    });
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
  });

  it("refuses an option that is not the cart's, rolls back visitor cart, and never calls setEmail", async () => {
    expect(await expressConfirmAction({ ...payment, shippingOption: "so_other" })).toEqual({
      ok: false,
      errors: { shippingOption: "invalid" },
    });
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
    expect(setEmail).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
  });

  it("rolls back visitor cart on <= 0 recalculated total without calling setEmail (M9 LOG-11)", async () => {
    setShippingMethod.mockResolvedValueOnce({ ...cart, total: eur(0) });
    expect(await expressConfirmAction({ ...payment, amount: 0 })).toEqual({
      ok: false,
      errors: {},
      form: "incomplete",
    });
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
    expect(setEmail).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
  });

  it("answers `changed` when the cart's total is not what the wallet showed, rolls back visitor cart, and keeps no email/token (M9 LOG-11)", async () => {
    expect(await expressConfirmAction({ ...payment, amount: 2000 })).toEqual({
      ok: false,
      errors: {},
      form: "rejected",
      reason: "changed",
    });
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
    expect(setEmail).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
    expect(ensurePaymentSession).not.toHaveBeenCalled();
  });

  it("does not roll back visitor cart when express source total mismatches (M9 LOG-11)", async () => {
    expect(await expressConfirmAction({ ...payment, source: "express", amount: 2000 })).toEqual({
      ok: false,
      errors: {},
      form: "rejected",
      reason: "changed",
    });
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(restoreExpressBefore).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
    expect(setEmail).not.toHaveBeenCalled();
  });

  it("rolls back visitor cart when setShippingMethod or keepPaymentToken rejects mid-sequence (M9 LOG-11)", async () => {
    setShippingMethod.mockRejectedValueOnce(new Error("shipping failed"));
    await expect(expressConfirmAction(payment)).rejects.toThrow("shipping failed");
    expect(restoreExpressBefore).toHaveBeenCalledTimes(1);
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
    expect(setEmail).not.toHaveBeenCalled();

    restoreExpressBefore.mockClear();
    updateTag.mockClear();
    keepPaymentToken.mockRejectedValueOnce(new Error("token failed"));
    await expect(expressConfirmAction(payment)).rejects.toThrow("token failed");
    expect(setEmail).toHaveBeenCalledWith("probe@example.com", "en-US", "visitor");
    expect(restoreExpressBefore).toHaveBeenCalledTimes(1);
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
  });

  it("does not roll back visitor cart when setShippingMethod or keepPaymentToken rejects on express source (M9 LOG-11)", async () => {
    setShippingMethod.mockRejectedValueOnce(new Error("shipping failed"));
    await expect(expressConfirmAction({ ...payment, source: "express" })).rejects.toThrow(
      "shipping failed",
    );
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(restoreExpressBefore).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();

    keepPaymentToken.mockRejectedValueOnce(new Error("token failed"));
    await expect(expressConfirmAction({ ...payment, source: "express" })).rejects.toThrow(
      "token failed",
    );
    expect(restoreExpressBefore).not.toHaveBeenCalled();
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("refuses when the region does not offer Stripe, and writes nothing", async () => {
    listPaymentProviders.mockResolvedValue(["pp_system_default"]);
    expect(await expressConfirmAction(payment)).toMatchObject({ ok: false, form: "incomplete" });
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(setEmail).not.toHaveBeenCalled();
    expect(setAddresses).not.toHaveBeenCalled();
    expect(setShippingMethod).not.toHaveBeenCalled();
    expect(keepPaymentToken).not.toHaveBeenCalled();
  });

  it("refuses a token that is not a ConfirmationToken's id", async () => {
    expect(
      await expressConfirmAction({ ...payment, confirmationToken: "pm_card_visa" }),
    ).toMatchObject({ ok: false, errors: { confirmationToken: "pattern" } });
  });
});

describe("expressTotalAction", () => {
  it("answers the cart's total", async () => {
    expect(await expressTotalAction({ market: "en-de" })).toEqual({
      ok: true,
      data: { total: 20, currency: "eur" },
    });
  });
});

describe("expressRestoreAction (the sheet closed without a payment)", () => {
  it("writes back what the cart had, with only one of its options, and answers the total", async () => {
    restoreExpressBefore.mockImplementation(async (canShip: (id: string) => Promise<boolean>) => {
      expect(await canShip("so_pickup")).toBe(true);
      expect(await canShip("so_other")).toBe(false);
      return shipped("so_pickup", 0);
    });
    expect(await expressRestoreAction({ market: "en-de" })).toEqual({
      ok: true,
      data: { total: 20, currency: "eur" },
    });
    expect(restoreExpressBefore).toHaveBeenCalledWith(expect.any(Function), "en-US");
    expect(updateTag).toHaveBeenCalledWith("cart");
  });
});

describe("expressStartAction and express source actions (M8 D166, D170)", () => {
  const startInput = {
    market: "en-de",
    variantId: "var_1",
    quantity: 2,
    countryCode: "DE",
    postalCode: "10115",
    city: "Berlin",
  };

  it("validates country, consumes express-cart limit, creates express cart, sets partial address and first rate", async () => {
    const answer = await expressStartAction(startInput);
    expect(consumeLimit).toHaveBeenCalledWith("express-cart");
    expect(createExpressCart).toHaveBeenCalledWith(
      { regionId: "reg_eu", locale: "en-US", market: "en-de" },
      "var_1",
      2,
    );
    expect(setAddresses).toHaveBeenCalledWith(
      {
        first_name: "",
        last_name: "",
        address_1: "",
        city: "Berlin",
        postal_code: "10115",
        country_code: "de",
      },
      undefined,
      "en-US",
      "express",
    );
    expect(setShippingMethod).toHaveBeenCalledWith("so_standard", "en-US", "express");
    expect(updateTag).not.toHaveBeenCalled();
    expect(answer).toEqual({
      ok: true,
      data: {
        rates: [
          { id: "so_standard", name: "Standard", amount: 5 },
          { id: "so_express", name: "Express", amount: 12 },
        ],
        total: 25,
        currency: "eur",
      },
    });
  });

  it("refuses a country outside the region before consuming limit or creating a cart", async () => {
    expect(await expressStartAction({ ...startInput, countryCode: "US" })).toEqual({
      ok: false,
      errors: { countryCode: "invalid" },
    });
    expect(consumeLimit).not.toHaveBeenCalled();
    expect(createExpressCart).not.toHaveBeenCalled();
  });

  it("enforces D170 express-cart limit with retryAfter", async () => {
    consumeLimit.mockResolvedValueOnce({ allowed: false, retryAfter: 1200 });
    expect(await expressStartAction(startInput)).toEqual({
      ok: false,
      errors: {},
      form: "too-many",
      retryAfter: 1200,
    });
    expect(createExpressCart).not.toHaveBeenCalled();
  });

  it("routes express source writes to the express cart without keepExpressBefore or updateTag('cart')", async () => {
    await expressAddressAction({
      market: "en-de",
      source: "express",
      countryCode: "DE",
      postalCode: "10115",
      city: "Berlin",
    });
    expect(getCart).toHaveBeenCalledWith("en-US", "express");
    expect(keepExpressBefore).not.toHaveBeenCalled();
    expect(setAddresses).toHaveBeenCalledWith(expect.any(Object), undefined, "en-US", "express");
    expect(setShippingMethod).toHaveBeenCalledWith("so_standard", "en-US", "express");
    expect(updateTag).not.toHaveBeenCalled();

    await expressRateAction({ market: "en-de", source: "express", shippingOption: "so_express" });
    expect(setShippingMethod).toHaveBeenCalledWith("so_express", "en-US", "express");
    expect(updateTag).not.toHaveBeenCalled();

    await expressConfirmAction({
      market: "en-de",
      source: "express",
      email: "buyer@example.com",
      name: "Anna Papas",
      countryCode: "DE",
      address1: "1 Main St",
      city: "Berlin",
      postalCode: "10115",
      shippingOption: "so_standard",
      confirmationToken: "ctoken_1",
      amount: 2500,
    });
    expect(keepPaymentToken).toHaveBeenCalledWith("ctoken_1", "en-US", "express");
    expect(prepareCompletion).toHaveBeenCalledWith(
      "en-US",
      { market: "/de/en", language: "en", key: "en-de" },
      "express",
    );
    expect(ensurePaymentSession).toHaveBeenCalledWith("pp_stripe_stripe", "en-US", {}, "express");
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("clears the express cart cookie on expressCancelAction", async () => {
    expect(await expressCancelAction({ market: "en-de" })).toEqual({
      ok: true,
      data: { cleared: true },
    });
    expect(removeExpressCartId).toHaveBeenCalledTimes(1);
    expect(restoreExpressBefore).not.toHaveBeenCalled();
  });
});
