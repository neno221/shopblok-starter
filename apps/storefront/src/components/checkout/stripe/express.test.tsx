// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExpressOptions, MountedExpress } from "./stripe-client";

const checkoutMocks = vi.hoisted(() => ({
  expressStart: vi.fn(),
  expressAddress: vi.fn(),
  expressRate: vi.fn(),
  expressConfirm: vi.fn(),
  expressTotal: vi.fn(),
  expressCancel: vi.fn(),
  expressRestore: vi.fn(),
}));

const mountMock = vi.hoisted(() => ({
  mountExpressCheckout: vi.fn<(options: ExpressOptions) => Promise<MountedExpress>>(),
}));

vi.mock("../../../lib/actions/checkout", () => checkoutMocks);
vi.mock("./stripe-client", () => ({
  mountExpressCheckout: mountMock.mountExpressCheckout,
}));

const { ExpressCheckoutIsland } = await import("./express");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;

const baseProps = {
  placement: "buy-box" as const,
  market: "en-us",
  publishableKey: "pk_test_x",
  locale: "en-US",
  currency: "usd",
  amount: 59,
  countries: ["us"],
  lineItems: [{ name: "Heritage Hoodie", amount: 5900 }],
  buyNow: {
    productHandle: "hoodie",
    variantId: "var_1",
    quantity: 1,
  },
  words: {
    title: "Express checkout",
    address: "Bad address",
    changed: "Total changed",
    failed: "Payment failed",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("ExpressCheckoutIsland (M8 T121)", () => {
  it("retries expressStart after a rejected first address, then uses expressAddress on subsequent changes", async () => {
    let captured: ExpressOptions | undefined;
    const mounted: MountedExpress = { update: vi.fn(), destroy: vi.fn() };
    mountMock.mountExpressCheckout.mockImplementation(async (options) => {
      captured = options;
      return mounted;
    });

    await act(async () => {
      root.render(<ExpressCheckoutIsland {...baseProps} />);
      await Promise.resolve();
    });

    expect(captured).toBeDefined();

    // First address (fresh = true) fails -> returns null, keeps sheet open, buyNowStarted stays false.
    checkoutMocks.expressStart.mockResolvedValueOnce({
      ok: false,
      form: "address",
      errors: { countryCode: "Invalid" },
    });
    const first = await captured!.onAddress({ countryCode: "zz" }, true);
    expect(first).toBeNull();
    expect(checkoutMocks.expressStart).toHaveBeenCalledTimes(1);
    expect(checkoutMocks.expressAddress).not.toHaveBeenCalled();

    // Second address in the same sheet (fresh = false) retries expressStart and succeeds.
    checkoutMocks.expressStart.mockResolvedValueOnce({
      ok: true,
      data: { rates: [{ id: "so_1", name: "Standard", amount: 5 }], total: 64 },
    });
    const second = await captured!.onAddress({ countryCode: "us", postalCode: "10001" }, false);
    expect(second).toEqual({
      rates: [{ id: "so_1", name: "Standard", amount: 5 }],
      total: 64,
    });
    expect(checkoutMocks.expressStart).toHaveBeenCalledTimes(2);
    expect(checkoutMocks.expressAddress).not.toHaveBeenCalled();

    // Third address in the same sheet (fresh = false) now routes through expressAddress with source="express".
    checkoutMocks.expressAddress.mockResolvedValueOnce({
      ok: true,
      data: { rates: [{ id: "so_2", name: "Express", amount: 15 }], total: 74 },
    });
    const third = await captured!.onAddress({ countryCode: "us", postalCode: "90210" }, false);
    expect(third).toEqual({
      rates: [{ id: "so_2", name: "Express", amount: 15 }],
      total: 74,
    });
    expect(checkoutMocks.expressStart).toHaveBeenCalledTimes(2);
    expect(checkoutMocks.expressAddress).toHaveBeenCalledWith({
      market: "en-us",
      source: "express",
      fresh: false,
      countryCode: "us",
      postalCode: "90210",
    });

    // Cancelling resets buyNowStarted so a subsequent sheet calls expressStart again.
    checkoutMocks.expressCancel.mockResolvedValueOnce({ ok: true, data: {} });
    await captured!.onCancel();
    checkoutMocks.expressStart.mockResolvedValueOnce({
      ok: true,
      data: { rates: [{ id: "so_1", name: "Standard", amount: 5 }], total: 64 },
    });
    await captured!.onAddress({ countryCode: "us", postalCode: "10001" }, false);
    expect(checkoutMocks.expressStart).toHaveBeenCalledTimes(3);
  });

  it("applies prop changes that occur while mountExpressCheckout is resolving asynchronously", async () => {
    let resolveMount!: (value: MountedExpress) => void;
    const mounted: MountedExpress = { update: vi.fn(), destroy: vi.fn() };
    mountMock.mountExpressCheckout.mockImplementation(
      () =>
        new Promise<MountedExpress>((resolve) => {
          resolveMount = resolve;
        }),
    );

    await act(async () => {
      root.render(<ExpressCheckoutIsland {...baseProps} />);
    });
    expect(mountMock.mountExpressCheckout).toHaveBeenCalledTimes(1);

    const updatedLineItems = [{ name: "Heritage Hoodie × 2", amount: 11800 }];
    await act(async () => {
      root.render(
        <ExpressCheckoutIsland
          {...baseProps}
          amount={118}
          lineItems={updatedLineItems}
          buyNow={{ ...baseProps.buyNow, quantity: 2 }}
        />,
      );
    });
    expect(mounted.update).not.toHaveBeenCalled();

    await act(async () => {
      resolveMount(mounted);
      await Promise.resolve();
    });

    expect(mounted.update).toHaveBeenCalledWith({
      amount: 118,
      lineItems: updatedLineItems,
    });
  });

  it("wraps cart and buy-box placements in role='group' labelled by the title, and omits group on checkout", async () => {
    mountMock.mountExpressCheckout.mockResolvedValue({ update: vi.fn(), destroy: vi.fn() });

    for (const placement of ["buy-box", "cart"] as const) {
      await act(async () => {
        root.render(<ExpressCheckoutIsland {...baseProps} placement={placement} />);
        await Promise.resolve();
      });
      const wrapper = container.querySelector('[data-slot="express-checkout"]') as HTMLElement;
      const title = container.querySelector('[data-slot="express-checkout-title"]') as HTMLElement;
      expect(wrapper.getAttribute("role")).toBe("group");
      expect(title.id).toBeTruthy();
      expect(wrapper.getAttribute("aria-labelledby")).toBe(title.id);
    }

    await act(async () => {
      root.render(<ExpressCheckoutIsland {...baseProps} placement="checkout" />);
      await Promise.resolve();
    });
    const checkoutWrapper = container.querySelector(
      '[data-slot="express-checkout"]',
    ) as HTMLElement;
    expect(checkoutWrapper.getAttribute("role")).toBeNull();
    expect(checkoutWrapper.getAttribute("aria-labelledby")).toBeNull();
  });
});
