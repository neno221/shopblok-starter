// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"). The delivery's and the payment's lines,
// which the checkout's review (and `one-page`'s finished steps) and the receipt's parts draw alike:
// the shipping method's name and its price ("Free" for nothing), and the provider's name or the
// card's brand with its last four digits. Server components.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import { Price } from "@shopblok/ui/atoms/price";

/** The shipping method's name and its price, `free`'s word for nothing. */
function ShippingMethodLine({
  method,
  free,
  locale,
}: {
  method: { name: string; price: { amount: number; currencyCode: string } };
  free: string;
  locale: string;
}) {
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
      <span className="wrap-anywhere">{method.name}</span>
      {method.price.amount === 0 ? (
        <span className="font-medium text-success-foreground">{free}</span>
      ) : (
        <Price
          size="sm"
          amount={method.price.amount}
          currency={method.price.currencyCode}
          locale={locale}
        />
      )}
    </p>
  );
}

/** The words a card's line needs: "{brand} ending in {last4}" and the brands' names. */
type PaymentLineCopy = {
  card: string;
  brands: Messages["atoms"]["payment"];
};

/**
 * How the order is paid: a card's brand with its last four digits in words ("Visa ending in
 * 4242", M6 T100), or the method's name, or the brand's name for a method with no digits (Revolut).
 */
function PaymentLine({
  payment,
  copy,
  locale,
}: {
  payment: { name?: string; brand?: string; last4?: string };
  copy: PaymentLineCopy;
  locale: string;
}) {
  const brand =
    payment.brand === undefined
      ? undefined
      : Object.hasOwn(copy.brands, payment.brand)
        ? copy.brands[payment.brand as keyof PaymentLineCopy["brands"]]
        : payment.brand;
  // The digits go with the brand's name, or with the method's own name when there is no brand.
  const label = brand ?? payment.name;
  return (
    <p className="wrap-anywhere">
      {label !== undefined && payment.last4 !== undefined
        ? formatMessage(copy.card, { brand: label, last4: payment.last4 }, locale)
        : (payment.name ?? brand ?? "")}
    </p>
  );
}

export { PaymentLine, ShippingMethodLine };
export type { PaymentLineCopy };
