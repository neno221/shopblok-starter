import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

import { amountOf, orderSummary, readOrder, sendOrderEmail } from "../lib/order-email";

export type RefundRow = {
  id: string;
  amount?: unknown;
  created_at?: string | Date | null;
};

type PaymentRow = {
  id: string;
  refunds?: (RefundRow | null)[] | null;
  payment_collection?: { order?: { id: string } | null } | null;
};

/** Refunds ordered oldest-first (tie-broken by id) so concurrent refunds are never dropped. */
export function refundsOldestFirst(
  refunds: readonly (RefundRow | null)[] | null | undefined,
): RefundRow[] {
  return (refunds ?? [])
    .flatMap((each) => (each === null ? [] : [each]))
    .sort(
      (a, b) =>
        new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime() ||
        a.id.localeCompare(b.id),
    );
}

/**
 * A refund (D122, SPEC §6.2; M9 LOG-13): `payment.refunded` (a refund made in Medusa Admin, or the
 * refund of a received return) sends `refund-issued` to the order's address for every refund on
 * the payment that has not yet been notified, oldest-first. Checking `Modules.NOTIFICATION` for
 * existing `refund-issued-${refund.id}` keys (serialized per payment when `Modules.LOCKING` is
 * present) prevents concurrent refunds from dropping earlier e-mails or sending duplicates.
 */
export default async function paymentRefunded({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const run = async () => {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const { data: payments } = (await query.graph({
      entity: "payment",
      fields: [
        "id",
        "refunds.id",
        "refunds.amount",
        "refunds.created_at",
        "payment_collection.order.id",
      ],
      filters: { id: data.id },
    })) as { data: PaymentRow[] };
    const payment = payments[0];
    const refunds = refundsOldestFirst(payment?.refunds);
    const orderId = payment?.payment_collection?.order?.id;
    const order = orderId ? await readOrder(container, orderId) : null;
    if (refunds.length === 0 || order === null) {
      logger.warn(
        `payment.refunded: no refund or order for payment ${data.id}, so nothing was sent.`,
      );
      return;
    }

    const notifications = container.resolve(Modules.NOTIFICATION);
    const keys = refunds.map((refund) => `refund-issued-${refund.id}`);
    const existing = (await notifications.listNotifications({ idempotency_key: keys } as never, {
      select: ["idempotency_key", "status"] as never,
      take: keys.length,
    })) as unknown as { idempotency_key?: string | null; status?: string | null }[];
    const alreadySent = new Set(
      existing
        .filter((entry) => entry.status !== "failure" && typeof entry.idempotency_key === "string")
        .map((entry) => entry.idempotency_key as string),
    );

    for (const refund of refunds) {
      const idempotencyKey = `refund-issued-${refund.id}`;
      if (alreadySent.has(idempotencyKey)) continue;
      const summary = await orderSummary(container, order, {
        totals: { refunded: amountOf(refund.amount) },
        shipTo: false,
      });
      await sendOrderEmail(container, {
        order,
        type: "refund-issued",
        template: "refund-issued",
        summary,
        values: { amount: summary.totals[0]?.amount ?? "" },
        idempotencyKey,
      });
      alreadySent.add(idempotencyKey);
    }
  };

  const locking = container.resolve(Modules.LOCKING, { allowUnregistered: true });
  if (locking) {
    await locking.execute(`payment-refunded:${data.id}`, run, { timeout: 10 });
  } else {
    await run();
  }
}

export const config: SubscriberConfig = {
  event: "payment.refunded",
};
