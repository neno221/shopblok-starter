// Ours (T52, SETUP.md "Cart and checkout (T52)"; D65, SBP layouts/order-confirmation.md). The
// receipt's `<main>`, M3's layout and the `receipt` family's first member: the thanks as its one
// `<h1>`, the order's number, the date it was placed (in the market's time zone, D65, so an order
// placed after midnight in Cyprus shows that day) and the address its updates go to; then where it
// goes (AddressCard), how (the shipping method and its price) and how it is paid; the OrderSummary
// with its lines open; the OrderTimeline in the same time zone; and the way back to the shop. The
// parts the layouts share are in `parts.tsx` (T86); the account's order screen keeps M3's own for
// this layout. A server component.
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummary } from "@shopblok/ui/organisms/order-summary";
import { OrderTimeline } from "@shopblok/ui/organisms/order-timeline";
import {
  ReceiptContinue,
  ReceiptDelivery,
  ReceiptPayment,
  ReceiptShipping,
  ReceiptThanks,
  orderConfirmationCopy,
  receiptSquareItemsClass,
  type OrderConfirmationCopy,
  type OrderConfirmationTemplateProps,
} from "./parts";

function OrderConfirmationDefault(props: OrderConfirmationTemplateProps) {
  const {
    order,
    summary,
    continueHref,
    copy,
    locale,
    timeZone = "UTC",
    mainId = "main",
    as: Root = "main",
    prefetch,
    className,
  } = props;
  const part = { order, copy, locale, timeZone };
  return (
    <Root
      id={mainId}
      data-slot="order-confirmation-template"
      data-variant="default"
      className={cn("mx-auto w-full max-w-3xl min-w-0 px-4 py-8 md:px-6 md:py-12", className)}
    >
      <div
        data-slot="order-confirmation-card"
        className="flex min-w-0 flex-col gap-6 overflow-hidden rounded-xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-8 print:rounded-none print:ring-0"
      >
        <ReceiptThanks {...part} />
        <div className="grid min-w-0 grid-cols-1 gap-6 border-y border-border py-5 sm:grid-cols-3">
          <ReceiptShipping {...part} />
          <ReceiptDelivery {...part} className="sm:border-s sm:border-border sm:ps-5" />
          <ReceiptPayment {...part} className="sm:border-s sm:border-border sm:ps-5" />
        </div>
        <OrderSummary
          {...summary}
          copy={copy.summary}
          rowCopy={copy.rows}
          locale={locale}
          defaultOpen
          prefetch={prefetch}
          className={cn(
            "rounded-none border-0 bg-transparent p-0 ring-0",
            receiptSquareItemsClass,
            "[&_[data-slot=order-summary-rows]]:-mx-6 [&_[data-slot=order-summary-rows]]:border-y [&_[data-slot=order-summary-rows]]:border-border [&_[data-slot=order-summary-rows]]:bg-muted/30 [&_[data-slot=order-summary-rows]]:px-6 [&_[data-slot=order-summary-rows]]:py-4 sm:[&_[data-slot=order-summary-rows]]:-mx-8 sm:[&_[data-slot=order-summary-rows]]:px-8",
          )}
        />
        <OrderTimeline
          events={order.events}
          copy={copy.timeline}
          locale={locale}
          timeZone={timeZone}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-3 border-t border-border pt-5 print:hidden">
          <ReceiptContinue
            continueHref={continueHref}
            copy={copy}
            prefetch={prefetch}
            size="sm"
          />
        </div>
      </div>
    </Root>
  );
}

export { OrderConfirmationDefault, orderConfirmationCopy };
export type { OrderConfirmationCopy, OrderConfirmationTemplateProps };
