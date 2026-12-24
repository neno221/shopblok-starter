// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99). The
// `timeline-first` receipt: where the order is comes first. The thanks (or the account's heading),
// then OrderTimeline in a card of its own, then where it goes, how and how it is paid, side by side
// from a container 42 rem wide, then the summary with its lines open, and the way on. One column. A
// server component.
import { formatMessage } from "@shopblok/i18n/format";
import { Link } from "@shopblok/ui/atoms/link";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummary } from "@shopblok/ui/organisms/order-summary";
import { OrderTimeline } from "@shopblok/ui/organisms/order-timeline";
import { TruckIcon } from "lucide-react";
import type * as React from "react";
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

type LinkHref = React.ComponentProps<typeof Link>["href"];

function OrderConfirmationTimelineFirst(props: OrderConfirmationTemplateProps) {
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
  const tracked = [...order.events]
    .reverse()
    .find(
      (event) =>
        event.carrier !== undefined ||
        event.trackingNumber !== undefined ||
        event.trackingUrl !== undefined,
    );
  return (
    <ReceiptRoot
      variant="timeline-first"
      mainId={mainId}
      as={as}
      account={account}
      className={cn(account === undefined && "max-w-5xl", className)}
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-6 rounded-xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-8">
          <ReceiptTop props={props} />
          <div className="grid min-w-0 grid-cols-1 gap-6 border-t border-border pt-5 @2xl:grid-cols-3">
            <ReceiptShipping {...part} />
            <ReceiptDelivery {...part} className="@2xl:border-s @2xl:border-border @2xl:ps-5" />
            <ReceiptPayment {...part} className="@2xl:border-s @2xl:border-border @2xl:ps-5" />
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-6 @3xl:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] @3xl:items-start">
          <div
            data-slot="order-confirmation-status"
            className="min-w-0 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 @3xl:sticky @3xl:top-4 sm:p-6"
          >
            <OrderTimeline
              events={order.events}
              copy={copy.timeline}
              locale={locale}
              timeZone={timeZone}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            {tracked === undefined ? null : (
              <div
                data-slot="order-confirmation-tracking"
                className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-background text-foreground ring-1 ring-foreground/10">
                    <TruckIcon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5 wrap-anywhere">
                    {tracked.carrier === undefined ? null : (
                      <p className="font-medium text-foreground">
                        {formatMessage(
                          copy.timeline.carrier,
                          { carrier: tracked.carrier },
                          locale,
                        )}
                      </p>
                    )}
                    {tracked.trackingNumber === undefined ? null : (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatMessage(
                          copy.timeline.tracking,
                          { number: tracked.trackingNumber },
                          locale,
                        )}
                      </p>
                    )}
                  </div>
                </div>
                {tracked.trackingUrl === undefined ? null : (
                  <Link
                    href={tracked.trackingUrl as LinkHref}
                    variant="standalone"
                    target="_blank"
                    newTabLabel={copy.timeline.newTab}
                    className="w-fit shrink-0 text-sm font-medium"
                  >
                    {copy.timeline.track}
                    {tracked.trackingNumber === undefined ? null : (
                      <VisuallyHidden> {tracked.trackingNumber}</VisuallyHidden>
                    )}
                  </Link>
                )}
              </div>
            )}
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
          </div>
        </div>
        <ReceiptEnd props={props} size="sm" />
      </div>
    </ReceiptRoot>
  );
}

export { OrderConfirmationTimelineFirst };
