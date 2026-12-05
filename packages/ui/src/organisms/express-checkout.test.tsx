import { catalogs, LOCALES } from "@shopblok/i18n";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExpressCheckout } from "./express-checkout";

describe("ExpressCheckout", () => {
  it.each(LOCALES)("renders fixture buttons and placement in %s", (locale) => {
    const m = catalogs[locale];
    const copy = { expressCheckout: m.organisms.expressCheckout, payment: m.atoms.payment };
    const { rerender } = render(
      <ExpressCheckout
        placement="checkout"
        methods={["applepay", "googlepay", "paypal"]}
        copy={copy}
      />,
    );
    const root = document.querySelector('[data-slot="express-checkout"]') as HTMLElement;
    expect(root.getAttribute("data-placement")).toBe("checkout");
    expect(root.getAttribute("data-express")).toBe("shown");
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(document.querySelector('[data-slot="express-checkout-title"]')).toBeNull();

    rerender(
      <ExpressCheckout placement="buy-box" methods={["applepay", "googlepay"]} copy={copy} />,
    );
    expect(root.getAttribute("data-placement")).toBe("buy-box");
    expect(document.querySelector('[data-slot="express-checkout-title"]')?.textContent).toBe(
      m.organisms.expressCheckout.title,
    );
  });

  it("renders status errors and hidden state", () => {
    const m = catalogs.en;
    const copy = { expressCheckout: m.organisms.expressCheckout, payment: m.atoms.payment };
    render(<ExpressCheckout placement="cart" methods={[]} state="hidden" error="declined" copy={copy} />);
    const root = document.querySelector('[data-slot="express-checkout"]') as HTMLElement;
    expect(root.getAttribute("data-express")).toBe("hidden");
    expect(screen.getByRole("status").textContent).toBe(m.organisms.expressCheckout.errors.declined);
  });
});
