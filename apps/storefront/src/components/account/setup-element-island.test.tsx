// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startPaymentSetup = vi.fn();
vi.mock("../../lib/actions/account", () => ({ startPaymentSetup }));

const mountSetupElement = vi.fn();
vi.mock("../checkout/stripe/stripe-client", () => ({ mountSetupElement }));

const { SetupElementIsland } = await import("./setup-element-island");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;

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

describe("SetupElementIsland", () => {
  it("clears aria-busy and announces error when setup fails to load", async () => {
    startPaymentSetup.mockResolvedValueOnce({ ok: false, form: "unavailable" });

    await act(async () => {
      root.render(
        <SetupElementIsland
          market="en-us"
          publishableKey="pk_test_x"
          locale="en-US"
          returnTo="/us/account/payment-methods"
          words={{
            noScript: "Needs JS",
            submit: "Save",
            saving: "Saving…",
            failed: "Setup failed",
          }}
        />,
      );
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    const host = container.querySelector('[data-slot="setup-element"] > div') as HTMLElement;
    const status = container.querySelector('[role="status"]') as HTMLElement;
    const submit = container.querySelector('[data-slot="setup-element-submit"]') as HTMLElement;
    expect(host.getAttribute("aria-busy")).toBe("false");
    expect(status.textContent).toBe("Setup failed");
    expect(submit.getAttribute("aria-disabled")).toBe("true");
  });
});
