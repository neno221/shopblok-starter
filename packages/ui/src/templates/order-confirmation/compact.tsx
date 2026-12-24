// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99). The `compact`
// receipt: one card. The thanks (or the account's heading), the total and the delivery (the method
// and the town), then "Order details", a native disclosure (`<details>`, so it opens without
// scripts) with the lines and the totals, where it goes, how it is paid and its history, and the
// way on. A server component.
import { Price } from "@shopblok/ui/atoms/price";
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummary } from "@shopblok/ui/organisms/order-summary";
import { OrderTimeline } from "@shopblok/ui/organisms/order-timeline";
import { ChevronDownIcon } from "lucide-react";
import {
  ReceiptEnd,
  ReceiptPayment,
  ReceiptRoot,
  ReceiptShipping,
  ReceiptTop,
  type OrderConfirmationTemplateProps,
} from "./parts";

function OrderConfirmationCompact(props: OrderConfirmationTemplateProps) {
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
  const words = copy.page;
  const part = { order, copy, locale, timeZone };
  const row = "flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1";
  return (
    <ReceiptRoot
      variant="compact"
      mainId={mainId}
      as={as}
      account={account}
      className={cn(account === undefined && "max-w-md", className)}
    >
      <div
        data-slot="order-confirmation-card"
        className="flex min-w-0 flex-col gap-5 rounded-xl bg-card p-6 font-mono text-card-foreground ring-1 ring-foreground/10"
      >
        <div className="min-w-0 [&_h1]:text-base [&_h1]:tracking-wider [&_h1]:uppercase [&_header]:items-center [&_header]:text-center [&_svg]:size-6">
          <ReceiptTop props={props} />
        </div>
        <dl className="flex min-w-0 flex-col gap-3 border-t border-dashed border-border pt-4 text-xs leading-snug">
          <div className={row}>
            <dt className="font-medium tracking-wider text-muted-foreground uppercase">
              {words.delivery}
            </dt>
            <dd className="min-w-0 text-end wrap-anywhere">
              {order.shippingMethod.name}
              {order.shippingAddress.city === undefined || order.shippingAddress.city === ""
                ? null
                : ` · ${order.shippingAddress.city}`}
            </dd>
          </div>
          <div className={cn(row, "border-y-4 border-double border-border py-3")}>
            <dt className="text-sm font-semibold tracking-wider uppercase">
              {words.compact.total}
            </dt>
            <dd data-slot="order-confirmation-total" className="text-lg font-bold tabular-nums">
              <Price
                amount={order.total.amount}
                currency={order.total.currencyCode}
                locale={locale}
              />
            </dd>
          </div>
        </dl>
        <details
          data-slot="order-confirmation-more"
          className="group min-w-0 border-b border-dashed border-border pb-2"
        >
          <summary className="-mx-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md px-2 text-xs font-medium tracking-wider uppercase outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 wrap-anywhere">{words.compact.details}</span>
            <ChevronDownIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="flex min-w-0 flex-col gap-5 pt-4 font-sans">
            <OrderSummary
              {...summary}
              copy={copy.summary}
              rowCopy={copy.rows}
              locale={locale}
              lines="open"
              prefetch={prefetch}
              className="rounded-none border-0 bg-transparent p-0 font-mono ring-0"
            />
            <ReceiptShipping {...part} className="border-t border-dashed border-border pt-4" />
            <ReceiptPayment {...part} className="border-t border-dashed border-border pt-4" />
            <div className="min-w-0 border-t border-dashed border-border pt-4">
              <OrderTimeline
                events={order.events}
                copy={copy.timeline}
                locale={locale}
                timeZone={timeZone}
              />
            </div>
          </div>
        </details>
        <div className="flex justify-center">
          <ReceiptEnd props={props} size="sm" className="self-center" />
        </div>
      </div>
    </ReceiptRoot>
  );
}

export { OrderConfirmationCompact };
