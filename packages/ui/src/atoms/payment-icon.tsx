// Ours, on the tokens (T23, SETUP.md "Atoms (T23)"; the marks' import changed in T34). The mark of a
// payment method, drawn in one colour (`fill-current`: the text's colour) as an image named by
// `label` (D30). The eight marks of D31 come from `payment-marks.ts`, a copy of their paths from
// `simple-icons` (CC0; each mark remains its owner's trademark, packages/ui/NOTICE.md): importing the
// package's root made Vitest and `next dev` parse its 5.25 MB `index.mjs` on every cold start (PR 43
// review, item 14; the measurement is in SETUP.md, "Cart, checkout and account molecules (T34)").
// On the shop's payment pages the wallets' own artwork is drawn by Stripe's Elements (M6), not here.
import { cn } from "@shopblok/ui/lib/utils";
import type * as React from "react";
import { paymentMarks } from "./payment-marks";

/** The payment methods of D31, as simple-icons' slugs. */
export const paymentBrands = Object.keys(paymentMarks) as PaymentBrand[];

type PaymentBrand = keyof typeof paymentMarks;

// Optical viewBoxes inside simple-icons' 24 × 24 coordinate space so all eight marks align at a
// uniform visual height instead of letting tall portrait marks (Revolut, PayPal, Klarna) dwarf
// wide wordmarks (Visa, Google Pay). Keeps `payment-marks.ts` identical to `simple-icons`.
const viewBoxes: Record<PaymentBrand, string> = {
  visa: "-0.5 5.54 25 12.93",
  mastercard: "-0.5 2.73 25 18.54",
  americanexpress: "-0.5 -3 25 30",
  applepay: "-0.5 2.4 25 19.2",
  googlepay: "-0.5 4.94 25 14.12",
  revolut: "1.92 -3 20.16 30",
  paypal: "1.32 -3 21.36 30",
  klarna: "-0.5 -0.9 25 25.81",
};

const sizes = {
  sm: "h-4 w-auto",
  md: "h-5 w-auto",
  lg: "h-6 w-auto",
} as const;

type PaymentIconProps = Omit<React.ComponentProps<"svg">, "role" | "aria-label" | "children"> & {
  brand: PaymentBrand;
  /** The method's name ("Visa"): the image's accessible name. */
  label: string;
  size?: keyof typeof sizes;
};

function PaymentIcon({ brand, label, size = "md", className, ...props }: PaymentIconProps) {
  return (
    <svg
      data-slot="payment-icon"
      data-brand={brand}
      role="img"
      aria-label={label}
      viewBox={viewBoxes[brand]}
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0 fill-current", sizes[size], className)}
      {...props}
    >
      <path d={paymentMarks[brand].path} />
    </svg>
  );
}

export { PaymentIcon };
export type { PaymentBrand, PaymentIconProps };
