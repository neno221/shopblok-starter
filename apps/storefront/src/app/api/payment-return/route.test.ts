import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as IntentModule from "../../../lib/stripe/intent";

// M6 D117 (T100): the return from Stripe. The cart, the flash, the cookies and Stripe's answer are
// stand-ins: these tests are about what the route completes and where it sends the shopper.
const getMarketContext = vi.fn();
vi.mock("../../../lib/market-context", () => ({ getMarketContext }));
vi.mock("../../../lib/markets", () => ({
  mailTarget: () => ({ market: "/de/en", language: "en" }),
}));
const completeCart = vi.fn();
const readCartPayment = vi.fn();
vi.mock("../../../lib/medusa/cart", () => ({ completeCart, readCartPayment }));
const setReceipt = vi.fn();
const getExpressCartId = vi.fn();
const removeExpressCartId = vi.fn();
vi.mock("../../../lib/medusa/cookies", () => ({
  setReceipt,
  getExpressCartId,
  removeExpressCartId,
}));
const leaveFlash = vi.fn(async () => "key1");
vi.mock("../../../lib/flash", () => ({ leaveFlash }));
const stripePublishableKey = vi.fn(() => "pk_test_x" as string | null);
vi.mock("../../../lib/medusa/payment", () => ({
  STRIPE_PAYMENT_PROVIDER: "pp_stripe_stripe",
  stripePublishableKey,
}));
const readIntent = vi.fn();
vi.mock("../../../lib/stripe/intent", async (actual) => ({
  ...(await actual<typeof IntentModule>()),
  readIntent,
}));

const { GET } = await import("./route");

const context = {
  market: { key: "en-de", htmlLang: "en", medusaLocale: "en-US" },
  map: {},
  url: (path: string) => `/de/en${path}`,
};

const back = (query: string) =>
  GET(new Request(`http://shop.test/api/payment-return?market=en-de${query}`));
const intent = "&payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_abc";

beforeEach(() => {
  vi.clearAllMocks();
  getMarketContext.mockResolvedValue(context);
  getExpressCartId.mockResolvedValue(undefined);
  readCartPayment.mockResolvedValue({ cartId: "cart_1", completed: false, intentId: "pi_1" });
  readIntent.mockResolvedValue({ status: "requires_capture", reason: null });
  completeCart.mockResolvedValue({ kind: "order", orderId: "order_1", countryCode: "de" });
});

describe("/api/payment-return", () => {
  it("completes the cart for its own authorised intent and goes to the receipt", async () => {
    const response = await back(intent);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/de/en/order/order_1/confirmed");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(readIntent).toHaveBeenCalledWith("pk_test_x", "pi_1", "pi_1_secret_abc", "en");
    expect(completeCart).toHaveBeenCalledWith(
      "en-US",
      {
        market: "/de/en",
        language: "en",
        key: "en-de",
      },
      "visitor",
    );
    expect(setReceipt).toHaveBeenCalledWith("order_1");
  });

  it("completes nothing for another cart's intent", async () => {
    readCartPayment.mockResolvedValue({ cartId: "cart_1", completed: false, intentId: "pi_2" });
    const response = await back(intent);
    expect(response.headers.get("location")).toBe(
      "/de/en/checkout/delivery?f=key1#main-payment-error",
    );
    expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
      errors: { paymentMethod: "unpaid" },
    });
    expect(readIntent).not.toHaveBeenCalled();
    expect(completeCart).not.toHaveBeenCalled();
  });

  it("completes nothing for a secret that is not the intent's", async () => {
    await back("&payment_intent=pi_1&payment_intent_client_secret=pi_2_secret_abc");
    expect(readCartPayment).not.toHaveBeenCalled();
    expect(completeCart).not.toHaveBeenCalled();
  });

  it("brings a refused payment back to the delivery step with the browser's reason", async () => {
    readIntent.mockResolvedValue({ status: "requires_payment_method", reason: "Card declined." });
    const response = await back(`${intent}&reason=${encodeURIComponent("Karte abgelehnt.")}`);
    expect(response.headers.get("location")).toBe(
      "/de/en/checkout/delivery?f=key1#main-payment-error",
    );
    expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
      errors: { paymentMethod: "declined" },
      values: { paymentReason: "Karte abgelehnt." },
    });
    expect(completeCart).not.toHaveBeenCalled();
  });

  it("shows no reason Stripe did not give, even when the URL has one", async () => {
    readIntent.mockResolvedValue({ status: "requires_payment_method", reason: null });
    await back(`${intent}&reason=anything`);
    expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
      errors: { paymentMethod: "unpaid" },
    });
  });

  it("lets Medusa decide when Stripe cannot be read: a paid intent goes to the receipt", async () => {
    readIntent.mockResolvedValue(null);
    const response = await back(intent);
    expect(response.headers.get("location")).toBe("/de/en/order/order_1/confirmed");
    expect(completeCart).toHaveBeenCalled();
    expect(setReceipt).toHaveBeenCalledWith("order_1");
  });

  it("and one Medusa refuses comes back unpaid to the delivery step", async () => {
    readIntent.mockResolvedValue(null);
    completeCart.mockResolvedValue({ kind: "cart", error: "payment not authorized", cart: {} });
    const response = await back(intent);
    expect(response.headers.get("location")).toBe(
      "/de/en/checkout/delivery?f=key1#main-payment-error",
    );
    expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
      errors: { paymentMethod: "unpaid" },
    });
    expect(setReceipt).not.toHaveBeenCalled();
  });

  it("sends a visitor without a cart to the cart page", async () => {
    readCartPayment.mockResolvedValue(null);
    expect((await back(intent)).headers.get("location")).toBe("/de/en/cart");
  });

  it("answers 404 without a market or without Stripe", async () => {
    getMarketContext.mockResolvedValue(null);
    expect((await back(intent)).status).toBe(404);
    getMarketContext.mockResolvedValue(context);
    stripePublishableKey.mockReturnValueOnce(null);
    expect((await back(intent)).status).toBe(404);
  });

  it("is rejected on the review page when Medusa refuses the order", async () => {
    completeCart.mockResolvedValue({ kind: "cart", error: "out of stock", cart: {} });
    expect((await back(intent)).headers.get("location")).toBe("/de/en/checkout/review?f=key1");
    expect(setReceipt).not.toHaveBeenCalled();
  });

  describe("express buy-now two-cart selection and failure redirects (M8 D166)", () => {
    it("completes only the express cart when express=<handle> is set, never touching the visitor cart", async () => {
      getExpressCartId.mockResolvedValue("cart_express");
      readCartPayment.mockImplementation(async (_provider: string, source: string) =>
        source === "express"
          ? { cartId: "cart_express", completed: false, intentId: "pi_1" }
          : { cartId: "cart_visitor", completed: false, intentId: "pi_vis" },
      );
      const response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/de/en/order/order_1/confirmed");
      expect(readCartPayment).toHaveBeenCalledWith("pp_stripe_stripe", "express");
      expect(readCartPayment).not.toHaveBeenCalledWith("pp_stripe_stripe", "visitor");
      expect(completeCart).toHaveBeenCalledWith(
        "en-US",
        { market: "/de/en", language: "en", key: "en-de" },
        "express",
      );
    });

    it("falls back to the visitor cart when an unrelated express cookie is present without express=<handle>", async () => {
      getExpressCartId.mockResolvedValue("cart_abandoned_express");
      readCartPayment.mockImplementation(async (_provider: string, source: string) =>
        source === "express"
          ? { cartId: "cart_abandoned_express", completed: false, intentId: "pi_old" }
          : { cartId: "cart_visitor", completed: false, intentId: "pi_1" },
      );
      const response = await back(intent);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/de/en/order/order_1/confirmed");
      expect(completeCart).toHaveBeenCalledWith(
        "en-US",
        { market: "/de/en", language: "en", key: "en-de" },
        "visitor",
      );
    });

    it("redirects failed PDP buy-now to /products/<handle>?express=declined|unpaid|rejected and clears the express cookie", async () => {
      readIntent.mockResolvedValue({ status: "requires_payment_method", reason: "Card declined." });
      let response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=declined",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);
      expect(leaveFlash).not.toHaveBeenCalled();

      vi.clearAllMocks();
      getMarketContext.mockResolvedValue(context);
      readCartPayment.mockResolvedValue({
        cartId: "cart_express",
        completed: false,
        intentId: "pi_1",
      });
      readIntent.mockResolvedValue({ status: "requires_payment_method", reason: null });
      response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=unpaid",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);

      vi.clearAllMocks();
      getMarketContext.mockResolvedValue(context);
      readCartPayment.mockResolvedValue({
        cartId: "cart_express",
        completed: false,
        intentId: "pi_1",
      });
      readIntent.mockResolvedValue({ status: "requires_capture", reason: null });
      completeCart.mockResolvedValue({ kind: "cart", error: "out of stock", cart: {} });
      response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=rejected",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);
    });

    it("sends missing express cart back to the product page (never /cart), and rejects invalid handle slugs", async () => {
      readCartPayment.mockResolvedValue(null);
      const missing = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(missing.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=unpaid",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);

      for (const bad of ["../admin", "//evil.com", "a/b", "foo.bar"]) {
        const res = await back(`${intent}&express=${encodeURIComponent(bad)}`);
        expect(res.status, bad).toBe(400);
      }
    });
  });

  describe("MedusaRequestError fallback redirects (M9 LOG-05)", () => {
    it("redirects to delivery with unavailable/rejected flash when readCartPayment throws MedusaRequestError", async () => {
      const { MedusaRequestError } = await import("../../../lib/medusa/sdk");
      readCartPayment.mockRejectedValueOnce(new MedusaRequestError("down", "unreachable"));
      let response = await back(intent);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/de/en/checkout/delivery?f=key1");
      expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
        form: "unavailable",
        errors: {},
      });

      vi.clearAllMocks();
      getMarketContext.mockResolvedValue(context);
      readCartPayment.mockRejectedValueOnce(new MedusaRequestError("bad", "rejected", 500));
      response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=rejected",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);
    });

    it("redirects cleanly when completeCart throws MedusaRequestError after Stripe is unreadable or paid", async () => {
      const { MedusaRequestError } = await import("../../../lib/medusa/sdk");
      readIntent.mockResolvedValueOnce(null);
      completeCart.mockRejectedValueOnce(new MedusaRequestError("timeout", "unreachable"));
      let response = await back(intent);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/de/en/checkout/delivery?f=key1");
      expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/delivery", {
        form: "unavailable",
        errors: {},
      });

      vi.clearAllMocks();
      getMarketContext.mockResolvedValue(context);
      getExpressCartId.mockResolvedValue(undefined);
      readCartPayment.mockResolvedValue({ cartId: "cart_1", completed: false, intentId: "pi_1" });
      readIntent.mockResolvedValueOnce({ status: "requires_capture", reason: null });
      completeCart.mockRejectedValueOnce(new MedusaRequestError("conflict", "rejected", 409));
      response = await back(intent);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/de/en/checkout/review?f=key1");
      expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/review", {
        form: "rejected",
        errors: {},
      });

      vi.clearAllMocks();
      getMarketContext.mockResolvedValue(context);
      readCartPayment.mockResolvedValue({
        cartId: "cart_express",
        completed: false,
        intentId: "pi_1",
      });
      readIntent.mockResolvedValueOnce({ status: "requires_capture", reason: null });
      completeCart.mockRejectedValueOnce(new MedusaRequestError("down", "unreachable"));
      response = await back(`${intent}&express=demo-heritage-hoodie`);
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        "/de/en/products/demo-heritage-hoodie?express=rejected",
      );
      expect(removeExpressCartId).toHaveBeenCalledTimes(1);
      expect(setReceipt).not.toHaveBeenCalled();
    });
  });
});

describe("Medusa's rate limit on the return (bug audit 2026-12-19, M12)", () => {
  it.each([
    [90, 90],
    [undefined, 60],
  ])("is said as too-many, with its wait (%s)", async (retryAfter, wait) => {
    const { MedusaRequestError } = await import("../../../lib/medusa/sdk");
    completeCart.mockRejectedValueOnce(
      new MedusaRequestError(
        retryAfter === undefined ? "limit" : `limit, retry after ${retryAfter} s.`,
        "rejected",
        429,
      ),
    );
    await back(intent);
    expect(leaveFlash).toHaveBeenCalledWith("/de/en/checkout/review", {
      form: "too-many",
      errors: {},
      retryAfter: wait,
    });
  });
});
