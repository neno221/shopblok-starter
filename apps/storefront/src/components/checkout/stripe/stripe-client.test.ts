// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stripe.js is a stand-in: these tests are about what the Element group is asked for (D119), not
// about Stripe. The Element's `change` handler is kept, to choose a tab as the shopper would.
let change: ((event: { value: { type: string } }) => void) | undefined;
const handlers = new Map<string, (event: unknown) => void>();
const update = vi.fn();
const elementsOf = vi.fn();
const createOf = vi.fn();
const element = {
  on: vi.fn((name: string, handler: (event: unknown) => void) => {
    handlers.set(name, handler);
    if (name === "change") change = handler as (event: { value: { type: string } }) => void;
  }),
  mount: vi.fn(),
  destroy: vi.fn(),
};
vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(async () => ({
    elements: (options: unknown) => {
      elementsOf(options);
      return {
        create: (type: string, opts: unknown) => {
          createOf(type, opts);
          return element;
        },
        update,
      };
    },
  })),
}));

const { mountExpressCheckout, mountPaymentElement } = await import("./stripe-client");
const { expressLineItemsFor } = await import("./stripe-options");

const mount = (saving: boolean) =>
  mountPaymentElement({
    publishableKey: "pk_test_x",
    locale: "en-US",
    amount: 25,
    currency: "eur",
    host: document.createElement("div"),
    saving,
  });

/** What the last `elements.update` asked about saving (`undefined`: never asked). */
const lastSaving = () =>
  update.mock.calls
    .map(([options]) => options as { setupFutureUsage?: string | null })
    .filter((options) => "setupFutureUsage" in options)
    .at(-1)?.setupFutureUsage;

describe("mountPaymentElement's saving (M6 D119)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    change = undefined;
  });

  it("asks the group to save when the box is ticked, and not when it is not", async () => {
    const mounted = await mount(true);
    expect(elementsOf).toHaveBeenCalledWith(
      expect.objectContaining({ setupFutureUsage: "off_session" }),
    );
    mounted.setSaving(false);
    expect(lastSaving()).toBeNull();
    mounted.setSaving(true);
    expect(lastSaving()).toBe("off_session");
  });

  it("never saves an Apple Pay or Google Pay card, whatever the box says (PR 142 review, item 3)", async () => {
    const mounted = await mount(true);
    for (const wallet of ["apple_pay", "google_pay"]) {
      change?.({ value: { type: wallet } });
      expect(lastSaving()).toBeNull();
      mounted.setSaving(false);
      mounted.setSaving(true);
      expect(lastSaving()).toBeNull();
      // Back on the card's tab, the ticked box saves again.
      change?.({ value: { type: "card" } });
      expect(lastSaving()).toBe("off_session");
    }
    change?.({ value: { type: "revolut_pay" } });
    expect(lastSaving()).toBe("off_session");
  });

  it("asks nothing while a wallet is chosen with the box not ticked", async () => {
    await mount(false);
    change?.({ value: { type: "apple_pay" } });
    change?.({ value: { type: "card" } });
    expect(lastSaving()).toBeUndefined();
  });
});

describe("expressLineItemsFor and mountExpressCheckout (M8 T121)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
  });

  it("builds lineItems only when sum matches total in smallest units", () => {
    expect(
      expressLineItemsFor(
        [
          { name: "Hoodie", amount: 49 },
          { name: "Mug", amount: 14 },
        ],
        "eur",
        63,
      ),
    ).toEqual([
      { name: "Hoodie", amount: 4900 },
      { name: "Mug", amount: 1400 },
    ]);
    expect(expressLineItemsFor([{ name: "Hoodie", amount: 49 }], "eur", 40)).toBeUndefined();
  });

  it("mounts without shippingRates in deferred PDP mode, resolves click synchronously with lineItems, and updates amount without remounting", async () => {
    const mounted = await mountExpressCheckout({
      publishableKey: "pk_test_x",
      locale: "en-US",
      currency: "eur",
      amount: 59,
      host: document.createElement("div"),
      countries: ["de", "fr"],
      lineItems: [{ name: "Heritage Hoodie", amount: 5900 }],
      onShown: vi.fn(),
      onAddress: vi.fn(async () => null),
      onRate: vi.fn(async () => null),
      onPay: vi.fn(async () => ({ error: "failed" as const })),
      onTotal: vi.fn(async () => null),
      onCancel: vi.fn(async () => null),
      returnUrl: "https://shop.test/api/payment-return?market=en-de&express=hoodie",
      onConfirmed: vi.fn(),
      onFailed: vi.fn(),
    });

    expect(createOf).toHaveBeenCalledWith(
      "expressCheckout",
      expect.not.objectContaining({ shippingRates: expect.anything() }),
    );
    expect(element.mount).toHaveBeenCalledTimes(1);

    const resolve = vi.fn();
    handlers.get("click")?.({ resolve });
    expect(resolve).toHaveBeenCalledWith({
      lineItems: [{ name: "Heritage Hoodie", amount: 5900 }],
    });

    mounted.update({
      amount: 118,
      lineItems: [{ name: "Heritage Hoodie × 2", amount: 11800 }],
    });
    expect(update).toHaveBeenCalledWith({ amount: 11800 });
    expect(element.mount).toHaveBeenCalledTimes(1);

    const resolveUpdated = vi.fn();
    handlers.get("click")?.({ resolve: resolveUpdated });
    expect(resolveUpdated).toHaveBeenCalledWith({
      lineItems: [{ name: "Heritage Hoodie × 2", amount: 11800 }],
    });
  });
});
