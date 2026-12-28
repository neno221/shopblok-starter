// Ours (M8 T121, D166): the Express Checkout Element's presentational frame, shared by the
// checkout's rail, the cart's summary and the product page's buy box. In the storefront,
// `ExpressCheckoutIsland` passes the Stripe Element's mount host as `children`; in the design
// system, `methods` draws fixture buttons for the wallets the shop can show. While `state` is
// `"hidden"`, `data-express="hidden"` lets the surrounding slot (`CheckoutExpressRail`,
// `CartSummary`, `BuyBox`) hide the entire box with `has-[[data-express=hidden]]:hidden`.
import type { Messages } from "@shopblok/i18n";
import type { ExpressCheckout as ExpressCheckoutContract } from "@shopblok/registry/contracts";
import { Button } from "@shopblok/ui/atoms/button";
import { PaymentIcon } from "@shopblok/ui/atoms/payment-icon";
import { cn } from "@shopblok/ui/lib/utils";
import type * as React from "react";

type ExpressCheckoutCopy = {
  expressCheckout: Messages["organisms"]["expressCheckout"];
  payment: Messages["atoms"]["payment"];
};

type ExpressCheckoutProps = Partial<ExpressCheckoutContract> & {
  copy: ExpressCheckoutCopy;
  /** The live Stripe Elements host when mounted in the browser. */
  children?: React.ReactNode;
  /** Live error message (e.g. from Stripe.js or a server action), overriding `error`. */
  errorMessage?: string | null;
  /** Active Stripe wallet names recorded for observability/testing. */
  methodsText?: string;
  className?: string;
};

function ExpressCheckout({
  placement = "checkout",
  methods = [],
  state = "shown",
  error,
  copy,
  children,
  errorMessage,
  methodsText,
  className,
}: ExpressCheckoutProps) {
  const shownError =
    errorMessage ?? (error === undefined ? null : copy.expressCheckout.errors[error]);

  return (
    <div
      data-slot="express-checkout"
      data-placement={placement}
      data-express={state}
      {...(methodsText !== undefined && methodsText !== "" ? { "data-methods": methodsText } : {})}
      className={cn(
        "flex min-w-0 flex-col gap-3",
        placement !== "checkout" &&
          "rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10",
        className,
      )}
    >
      {placement === "checkout" ? null : (
        <p
          data-slot="express-checkout-title"
          className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere"
        >
          {copy.expressCheckout.title}
        </p>
      )}
      {children !== undefined ? (
        children
      ) : (
        <div
          data-slot="express-checkout-buttons"
          className={cn(
            "grid min-w-0 gap-2",
            placement === "checkout"
              ? "grid-cols-1 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
              : "grid-cols-1",
          )}
        >
          {methods.map((brand) => (
            <Button key={brand} type="button" variant="outline" size="lg" className="w-full">
              <PaymentIcon brand={brand} label={copy.payment[brand]} size="lg" />
            </Button>
          ))}
        </div>
      )}
      <p role="status" className="text-xs font-medium text-destructive empty:hidden">
        {shownError}
      </p>
    </div>
  );
}

export { ExpressCheckout };
export type { ExpressCheckoutCopy, ExpressCheckoutProps };
