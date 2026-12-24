// Ours (T39, SETUP.md "Cart, checkout and account organisms (T39)"; SPEC §8.4). What an order costs,
// for the checkout's column and the confirmation: a section named by its heading ("Order summary"),
// the lines, then the rows (OrderSummaryRow) in one `<dl>`, so a screen reader reads "Subtotal,
// €149.97" as a pair, ending with the total. A line is what was bought, not a cart line: its picture
// (decoration, `alt=""`), its title, every chosen option ("Size: M"; SBP cart.md), the quantity in
// words and the line's total; no controls, because the checkout changes the cart on the cart page.
// Below `lg` the lines are collapsed behind a 44 px toggle ("Show order summary", "3 items"), which is
// the small client part (`order-summary-lines.tsx`), so the form of the step comes first on a phone;
// from `lg` the column has the room and the lines are always shown. Without JavaScript the toggle
// cannot work, so it is hidden and the lines are shown (`noscript:`). The rows are always shown: the
// total is what a shopper checks at every step. A server component but for the toggle: it formats
// every word and hands the toggle plain strings.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import type { OrderSummary as OrderSummaryContent } from "@shopblok/registry/contracts";
import { Image } from "@shopblok/ui/atoms/image";
import { Price } from "@shopblok/ui/atoms/price";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummaryRow } from "@shopblok/ui/molecules/order-summary-row";
import { Card } from "@shopblok/ui/primitives/card";
import { ImageOffIcon } from "lucide-react";
import NextLink from "next/link";
import { useId } from "react";
import type * as React from "react";
import { OrderSummaryLines } from "./order-summary-lines";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];
type HeadingLevel = 2 | 3 | 4 | 5 | 6;

type OrderSummaryProps = Omit<React.ComponentProps<"div">, "children"> &
  OrderSummaryContent & {
    /** The wording, from the catalog's `organisms.orderSummary`. */
    copy: Messages["organisms"]["orderSummary"];
    /** OrderSummaryRow's wording, from the catalog's `molecules.orderSummaryRow`. */
    rowCopy: Messages["molecules"]["orderSummaryRow"];
    /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
    locale: string;
    /** The heading's level in the page's outline: 2 unless the page wants another. */
    headingLevel?: HeadingLevel;
    /** The lines open at first below `lg` (the confirmation page, the design system's states). */
    defaultOpen?: boolean;
    /**
     * `open`: the lines always shown, with no toggle at any width (T86: inside a disclosure of its
     * own, the focused checkout's bar and the compact receipt's details). `toggle` unless given.
     */
    lines?: "toggle" | "open";
    /** `next/link` prefetch flag for optional per-line review links (`false` in DS). */
    prefetch?: boolean | null;
  };

function OrderSummary({
  currencyCode: _currency,
  items,
  itemCount,
  rows,
  copy,
  rowCopy,
  locale,
  headingLevel = 2,
  defaultOpen,
  lines = "toggle",
  prefetch,
  className,
  ...props
}: OrderSummaryProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  const list = (
    <ul
      role="list"
      aria-label={copy.items}
      data-slot="order-summary-items"
      className="flex min-w-0 flex-col divide-y divide-border"
    >
      {items.map((item) => (
        <li
          key={item.id}
          data-slot="order-summary-item"
          className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] gap-3 py-3 first:pt-0 last:pb-0"
        >
          <div className="w-14 shrink-0">
            {item.image === undefined ? (
              <div
                aria-hidden="true"
                className="flex aspect-square w-full items-center justify-center rounded-lg bg-muted text-muted-foreground ring-1 ring-foreground/10"
              >
                <ImageOffIcon className="size-5" />
              </div>
            ) : (
              <Image
                src={item.image.src}
                alt=""
                sizes="56px"
                ratio="square"
                radius="lg"
                className="ring-1 ring-foreground/10"
              />
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5 text-sm leading-snug">
              <p className="font-medium tracking-tight wrap-anywhere">{item.title}</p>
              {item.options.map((option, index) => (
                <p
                  key={`${option.option}-${index}`}
                  className="text-xs text-muted-foreground wrap-anywhere"
                >
                  {formatMessage(copy.option, option, locale)}
                </p>
              ))}
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatMessage(copy.quantity, { count: item.quantity }, locale)}
              </p>
              {item.reviewHref === undefined ? null : (
                <NextLink
                  href={item.reviewHref as LinkHref}
                  prefetch={prefetch}
                  data-slot="order-line-review"
                  className="mt-1 inline-flex min-h-11 w-fit max-w-full items-center text-sm font-medium text-foreground underline underline-offset-4 outline-none hover:no-underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {copy.writeReview}
                  <span className="sr-only">, {item.title}</span>
                </NextLink>
              )}
            </div>
            <p className="ms-auto text-sm font-semibold tabular-nums">
              <VisuallyHidden>{copy.lineTotal} </VisuallyHidden>
              <Price
                size="sm"
                amount={item.total.amount}
                currency={item.total.currencyCode}
                locale={locale}
              />
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <Card
      role="region"
      data-slot="order-summary"
      aria-labelledby={titleId}
      className={cn("min-w-0 gap-4 p-5", className)}
      {...props}
    >
      <Heading
        id={titleId}
        className="text-base leading-snug font-semibold tracking-tight wrap-anywhere"
      >
        {copy.title}
      </Heading>
      {lines === "open" ? (
        list
      ) : (
        <OrderSummaryLines
          copy={{
            show: copy.show,
            hide: copy.hide,
            count: formatMessage(copy.count, { count: itemCount }, locale),
          }}
          defaultOpen={defaultOpen}
        >
          {list}
        </OrderSummaryLines>
      )}
      <dl
        data-slot="order-summary-rows"
        className="flex min-w-0 flex-col border-t border-border pt-2"
      >
        {rows.map((row, index) => (
          <OrderSummaryRow key={`${row.kind}-${index}`} {...row} copy={rowCopy} locale={locale} />
        ))}
      </dl>
    </Card>
  );
}

export { OrderSummary };
export type { OrderSummaryProps };
