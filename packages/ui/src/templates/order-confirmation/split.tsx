// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99). The `split`
// receipt: the thanks (or the account's heading) across the top, then two columns from a container
// 48 rem wide: the lines and the totals (the summary, its lines open) at the start, and in a column
// beside them where it goes, how, how it is paid and its history. One column below that width, the
// summary first. A server component.
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummary } from "@shopblok/ui/organisms/order-summary";
import { OrderTimeline } from "@shopblok/ui/organisms/order-timeline";
import {
  ReceiptDelivery,
  ReceiptEnd,
  ReceiptPayment,
  ReceiptRoot,
  ReceiptShipping,
  ReceiptTop,
  receiptSquareItemsClass,
  type OrderConfirmationTemplateProps,
} from "./parts";

function OrderConfirmationSplit(props: OrderConfirmationTemplateProps) {
  const {
    order,
    summary,
    copy,
    locale,
    timeZone = "UTC",
    prefetch,
    mainId,
    as,
    account,
    className,
  } = props;
  const part = { order, copy, locale, timeZone };
  return (
    <ReceiptRoot
      variant="split"
      mainId={mainId}
      as={as}
      account={account}
      className={cn(account === undefined && "max-w-5xl", className)}
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <ReceiptTop props={props} />
          <ReceiptEnd props={props} size="sm" className="shrink-0 sm:self-end" />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] @3xl:items-start">
          <OrderSummary
            {...summary}
            copy={copy.summary}
            rowCopy={copy.rows}
            locale={locale}
            defaultOpen
            prefetch={prefetch}
            className={cn(
              "overflow-hidden rounded-xl border-0 bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6",
              receiptSquareItemsClass,
              "[&_[data-slot=order-summary-rows]]:-mx-5 [&_[data-slot=order-summary-rows]]:-mb-5 [&_[data-slot=order-summary-rows]]:border-t [&_[data-slot=order-summary-rows]]:border-border [&_[data-slot=order-summary-rows]]:bg-muted/30 [&_[data-slot=order-summary-rows]]:px-5 [&_[data-slot=order-summary-rows]]:py-4 sm:[&_[data-slot=order-summary-rows]]:-mx-6 sm:[&_[data-slot=order-summary-rows]]:-mb-6 sm:[&_[data-slot=order-summary-rows]]:px-6",
            )}
          />
          <div
            data-slot="order-confirmation-details"
            className={cn(
              "flex min-w-0 flex-col gap-5 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6",
              "@3xl:sticky @3xl:top-4",
            )}
          >
            <ReceiptShipping {...part} />
            <ReceiptDelivery {...part} className="border-t border-border pt-5" />
            <ReceiptPayment {...part} className="border-t border-border pt-5" />
            <div className="min-w-0 border-t border-border pt-5">
              <OrderTimeline
                events={order.events}
                copy={copy.timeline}
                locale={locale}
                timeZone={timeZone}
              />
            </div>
          </div>
        </div>
      </div>
    </ReceiptRoot>
  );
}

export { OrderConfirmationSplit };
