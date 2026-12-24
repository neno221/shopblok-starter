// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99). The `next-steps`
// receipt: the thanks, then what happens next as three cards (the e-mail on its way, the order being
// prepared for its delivery, and the account: an account to create for a guest, the order in the
// account for its owner, `followUp`), then where it goes, how, how it is paid and its history beside
// the summary, and the way back to the shop. On the account's order screen the cards are part of the
// thanks and are left out with it. A server component.
import { formatMessage } from "@shopblok/i18n/format";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { cn } from "@shopblok/ui/lib/utils";
import { OrderSummary } from "@shopblok/ui/organisms/order-summary";
import { OrderTimeline } from "@shopblok/ui/organisms/order-timeline";
import { MailIcon, PackageIcon, UserRoundIcon, type LucideIcon } from "lucide-react";
import NextLink from "next/link";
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

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function OrderConfirmationNextSteps(props: OrderConfirmationTemplateProps) {
  const {
    order,
    summary,
    followUp,
    copy,
    locale,
    timeZone = "UTC",
    prefetch,
    mainId = "main",
    as,
    account,
    className,
  } = props;
  const words = copy.page.nextSteps;
  const part = { order, copy, locale, timeZone };
  const titleId = `${mainId}-next-steps-title`;
  return (
    <ReceiptRoot
      variant="next-steps"
      mainId={mainId}
      as={as}
      account={account}
      className={cn(account === undefined && "max-w-3xl", className)}
    >
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-6 overflow-hidden rounded-xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-8">
          <ReceiptTop props={props} />
          <div className="grid min-w-0 grid-cols-1 gap-5 border-y border-border py-5 sm:grid-cols-3">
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
          <div className="flex min-w-0 flex-wrap items-center gap-3 border-t border-border pt-5">
            <ReceiptEnd props={props} size="sm" />
          </div>
        </div>
        {account !== undefined ? null : (
          <section
            data-slot="order-confirmation-next-steps"
            aria-labelledby={titleId}
            className="flex min-w-0 flex-col gap-3"
          >
            <h2
              id={titleId}
              className="text-sm leading-snug font-semibold tracking-tight wrap-anywhere"
            >
              {words.title}
            </h2>
            <ol
              role="list"
              className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <NextStep
                icon={MailIcon}
                title={words.email.title}
                text={formatMessage(words.email.text, { email: order.email }, locale)}
              />
              <NextStep
                icon={PackageIcon}
                title={words.delivery.title}
                text={
                  // Seven countries' addresses have no city (D65): the line says the method only.
                  order.shippingAddress.city === undefined || order.shippingAddress.city === ""
                    ? formatMessage(
                        words.delivery.textNoCity,
                        { method: order.shippingMethod.name },
                        locale,
                      )
                    : formatMessage(
                        words.delivery.text,
                        { method: order.shippingMethod.name, city: order.shippingAddress.city },
                        locale,
                      )
                }
              />
              {followUp === undefined ? null : (
                <NextStep
                  icon={UserRoundIcon}
                  title={words[followUp.kind].title}
                  text={words[followUp.kind].text}
                >
                  <NextLink
                    href={followUp.href as LinkHref}
                    prefetch={prefetch}
                    data-slot="order-confirmation-follow-up"
                    data-kind={followUp.kind}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "mt-auto max-w-full self-start",
                    )}
                  >
                    {words[followUp.kind].action}
                  </NextLink>
                </NextStep>
              )}
            </ol>
          </section>
        )}
      </div>
    </ReceiptRoot>
  );
}

/** One card of what happens next: its icon, its heading, its words and, for the account, its link. */
function NextStep({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <li
      data-slot="order-confirmation-next-step"
      className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-card p-4 text-card-foreground transition-colors hover:bg-muted/40"
    >
      <span className="flex size-8 items-center justify-center rounded-md bg-muted text-foreground">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-sm leading-snug font-semibold wrap-anywhere">{title}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">{text}</p>
      </div>
      {children}
    </li>
  );
}

export { OrderConfirmationNextSteps };
