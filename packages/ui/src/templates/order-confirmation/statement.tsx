// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99). The `statement`
// receipt: a document. The thanks (or the account's heading), the lines as a table (the product with
// its options, the quantity, the price of one from a container 32 rem wide, the line's total), the
// totals in a column at its end, then where it goes, how and how it is paid. It prints as it is, with
// no header, footer or navigation around it (`data-print="statement"`, the rule in `globals.css`)
// and without the way back to the shop. A server component.
import { formatMessage } from "@shopblok/i18n/format";
import { Image } from "@shopblok/ui/atoms/image";
import { Price } from "@shopblok/ui/atoms/price";
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummaryRow } from "@shopblok/ui/molecules/order-summary-row";
import { ImageOffIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import {
  ReceiptDelivery,
  ReceiptEnd,
  ReceiptPayment,
  ReceiptRoot,
  ReceiptShipping,
  ReceiptTop,
  type OrderConfirmationTemplateProps,
} from "./parts";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function OrderConfirmationStatement(props: OrderConfirmationTemplateProps) {
  const { order, summary, copy, locale, timeZone, prefetch, mainId, as, account, className } =
    props;
  const words = copy.page.statement;
  const part = { order, copy, locale, timeZone };
  const cell = "px-2 py-3.5 align-top first:ps-0 last:pe-0";
  const head =
    "h-10 px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase first:ps-0 last:pe-0";
  return (
    <ReceiptRoot
      variant="statement"
      mainId={mainId}
      as={as}
      account={account}
      className={cn(account === undefined && "max-w-4xl", className)}
    >
      <div
        data-print="statement"
        className="overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10 print:rounded-none print:ring-0"
      >
        <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <aside className="flex min-w-0 flex-col gap-5 border-b border-border bg-muted/20 p-6 lg:border-e lg:border-b-0">
            <ReceiptTop props={props} />
            <div className="flex flex-col gap-1 border-t border-border pt-4">
              <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {copy.page.compact.total}
              </span>
              <Price
                size="lg"
                amount={order.total.amount}
                currency={order.total.currencyCode}
                locale={locale}
                className="text-3xl font-bold tracking-tight tabular-nums"
              />
            </div>
            <ReceiptShipping {...part} className="border-t border-border pt-4" />
            <ReceiptDelivery {...part} className="border-t border-border pt-4" />
            <ReceiptPayment {...part} className="border-t border-border pt-4" />
            <div className="mt-auto flex min-w-0 pt-2 print:hidden">
              <ReceiptEnd props={props} size="sm" />
            </div>
          </aside>
          <div className="flex min-w-0 flex-col gap-6 p-6 sm:p-8">
            <div data-slot="order-statement" className="flex min-w-0 flex-col gap-4">
              <table className="w-full min-w-0 table-fixed border-collapse text-sm leading-snug">
                <caption className="mb-3 text-start text-sm font-semibold wrap-anywhere">
                  {words.caption}
                </caption>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(head, "text-start")}>
                      {words.product}
                    </th>
                    {/* Below `@md` the quantity is a line under the product, so the product's column
                        keeps a readable width on a phone (W7 review item 8). */}
                    <th scope="col" className={cn(head, "hidden w-16 text-end @md:table-cell")}>
                      {words.quantity}
                    </th>
                    <th scope="col" className={cn(head, "hidden w-24 text-end @lg:table-cell")}>
                      {words.price}
                    </th>
                    <th scope="col" className={cn(head, "w-24 text-end @md:w-28")}>
                      {words.total}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((line) => (
                    <tr
                      key={line.id}
                      data-slot="order-statement-line"
                      className="border-b border-border last:border-b-0"
                    >
                      <th scope="row" className={cn(cell, "text-start font-normal")}>
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="size-14 shrink-0">
                            {line.image === undefined ? (
                              <div
                                aria-hidden="true"
                                className="flex size-14 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                              >
                                <ImageOffIcon className="size-4" />
                              </div>
                            ) : (
                              <Image
                                src={line.image.src}
                                alt=""
                                sizes="56px"
                                ratio="square"
                                radius="lg"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="block font-medium wrap-anywhere">{line.title}</span>
                            {line.options.map((option, index) => (
                              <span
                                key={`${option.option}-${index}`}
                                className="block text-xs text-muted-foreground wrap-anywhere"
                              >
                                {formatMessage(copy.summary.option, option, locale)}
                              </span>
                            ))}
                            <span className="block text-xs text-muted-foreground @md:hidden">
                              {formatMessage(
                                copy.summary.quantity,
                                { count: line.quantity },
                                locale,
                              )}
                            </span>
                            {line.reviewHref === undefined ? null : (
                              <NextLink
                                href={line.reviewHref as LinkHref}
                                prefetch={prefetch}
                                data-slot="order-line-review"
                                className="mt-1 inline-flex min-h-11 w-fit max-w-full items-center text-xs font-medium text-foreground underline underline-offset-4 outline-none hover:no-underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50 print:hidden"
                              >
                                {copy.summary.writeReview}
                                <span className="sr-only">, {line.title}</span>
                              </NextLink>
                            )}
                          </div>
                        </div>
                      </th>
                      <td className={cn(cell, "hidden text-end text-muted-foreground tabular-nums @md:table-cell")}>
                        {line.quantity}
                      </td>
                      <td className={cn(cell, "hidden text-end @lg:table-cell")}>
                        <Price
                          size="sm"
                          amount={line.unitPrice.amount}
                          currency={line.unitPrice.currencyCode}
                          locale={locale}
                        />
                      </td>
                      <td className={cn(cell, "text-end font-semibold")}>
                        <Price
                          size="sm"
                          amount={line.total.amount}
                          currency={line.total.currencyCode}
                          locale={locale}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl
                data-slot="order-summary-rows"
                className="ms-auto flex w-full max-w-xs min-w-0 flex-col border-t border-border pt-3 tabular-nums"
              >
                {summary.rows.map((row, index) => (
                  <OrderSummaryRow
                    key={`${row.kind}-${index}`}
                    {...row}
                    copy={copy.rows}
                    locale={locale}
                  />
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>
    </ReceiptRoot>
  );
}

export { OrderConfirmationStatement };
