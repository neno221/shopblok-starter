// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ElementOptions, MountedElement } from "./stripe-client";

const mountMock = vi.hoisted(() => ({
  mountPaymentElement: vi.fn<(options: ElementOptions) => Promise<MountedElement>>(),
}));

vi.mock("./stripe-client", () => ({
  mountPaymentElement: mountMock.mountPaymentElement,
}));

const { PaymentElementIsland } = await import("./payment-element-island");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let form: HTMLFormElement;

const baseProps = {
  publishableKey: "pk_test_x",
  locale: "en-US",
  currency: "usd",
  base: 50,
  shipping: { so_1: 5 },
  selected: "so_1",
  words: {
    noScript: "Needs JS",
    failed: "Payment load failed",
    loadingWait: "Still loading payment form",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  form = document.createElement("form");
  document.body.append(form);
  const holder = document.createElement("div");
  form.append(holder);
  root = createRoot(holder);
});

afterEach(() => {
  act(() => root.unmount());
  form.remove();
});

describe("PaymentElementIsland", () => {
  it("clears aria-busy and announces error when Stripe fails to load", async () => {
    mountMock.mountPaymentElement.mockRejectedValueOnce(new Error("Stripe unavailable"));

    await act(async () => {
      root.render(<PaymentElementIsland {...baseProps} />);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    const host = form.querySelector('[data-slot="payment-element"] > div') as HTMLElement;
    const status = form.querySelector('[role="status"]') as HTMLElement;
    expect(host.getAttribute("aria-busy")).toBe("false");
    expect(status.textContent).toBe("Payment load failed");
  });

  it("announces loadingWait when submitted while Payment Element is still loading", async () => {
    mountMock.mountPaymentElement.mockReturnValueOnce(new Promise(() => undefined));

    await act(async () => {
      root.render(<PaymentElementIsland {...baseProps} />);
      await Promise.resolve();
    });

    const host = form.querySelector('[data-slot="payment-element"] > div') as HTMLElement;
    expect(host.getAttribute("aria-busy")).toBe("true");

    act(() => {
      form.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    });

    const status = form.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toBe("Still loading payment form");
  });
});
