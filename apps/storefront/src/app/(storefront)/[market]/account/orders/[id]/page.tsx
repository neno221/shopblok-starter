import { formatMessage } from "@shopblok/i18n";
import { AccountTemplate } from "@shopblok/ui/templates/account";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { accountPageContext, accountProps, SignInFirst } from "../../../../../../lib/account-page";
import { getOrder } from "../../../../../../lib/medusa/orders";
import { toAccountOrder } from "../../../../../../lib/view-models/account";
import { paymentNames } from "../../../../../../lib/view-models/checkout";
import { getShellData } from "../../../../../../components/shell/shell-data";

// D64 (T53): one of the customer's orders, with its history and the way to return it. Only the
// customer's own: `getOrder` checks the order's customer against the signed-in one, and another's
// order is the same 404 as one that does not exist. Dynamic and blocking; `noindex`.

export const instant = false;

type Props = { params: Promise<{ id: string }> };

const readAccountPage = cache(() => accountPageContext());
const readOrder = cache((id: string, locale: string) => getOrder(id, locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ id }, page] = await Promise.all([params, readAccountPage()]);
  const { customer, market, messages } = page;
  if (customer === null) {
    return {
      title: messages.templates.auth.login.title,
      robots: { index: false, follow: false },
    };
  }
  const order = await readOrder(id, market.medusaLocale);
  const title =
    order === null
      ? messages.templates.account.orders.title
      : formatMessage(
          messages.templates.account.order.title,
          { number: String(order.displayId) },
          market.htmlLang,
        );
  return { title, robots: { index: false, follow: false } };
}

export default async function AccountOrderPage({ params }: Props) {
  const [{ id }, page] = await Promise.all([params, readAccountPage()]);
  const { customer, context, market, messages } = page;
  const path = `/account/orders/${encodeURIComponent(id)}`;
  if (customer === null) return <SignInFirst page={page} path={path} />;
  const [{ signOut, ...common }, order, { templates, features }] = await Promise.all([
    accountProps(page, "orders"),
    readOrder(id, market.medusaLocale),
    getShellData(),
  ]);
  if (order === null) notFound();
  const screen = toAccountOrder(
    order,
    context.hrefs,
    paymentNames(messages),
    context.url("/account/orders"),
    context.url(`/account/returns/${encodeURIComponent(order.id)}`),
    { reviewsOn: features.reviews },
  );
  if (screen === null) notFound();
  // D101: the order's page takes the receipt's variant from the `templates` global.
  return (
    <AccountTemplate
      {...common}
      screen={{ ...screen, variant: templates.receipt }}
      actions={{ signOut }}
    />
  );
}
