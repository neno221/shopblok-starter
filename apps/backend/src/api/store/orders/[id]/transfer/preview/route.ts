import { createHash, timingSafeEqual } from "node:crypto";

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ChangeActionType,
  ContainerRegistrationKeys,
  MedusaError,
  OrderChangeStatus,
  OrderStatus,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";

export const StorePreviewOrderTransfer = z.object({
  token: z.string().min(1).max(2048),
});
export type StorePreviewOrderTransferType = z.infer<typeof StorePreviewOrderTransfer>;

type OrderRow = {
  id: string;
  display_id?: number | null;
  status?: string | null;
  canceled_at?: string | Date | null;
  is_draft_order?: boolean | null;
};

type OrderChangeRow = {
  id: string;
  status?: string | null;
  change_type?: string | null;
  canceled_at?: string | Date | null;
  confirmed_at?: string | Date | null;
  declined_at?: string | Date | null;
  actions?: ({ action?: string | null; details?: Record<string, unknown> | null } | null)[] | null;
};

function tokenMatches(expected: unknown, given: string): boolean {
  if (typeof expected !== "string" || expected.length === 0) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(given).digest();
  return timingSafeEqual(a, b);
}

/**
 * `POST /store/orders/:id/transfer/preview` (M9 SEC-03): validates a pending order transfer's
 * secret `token` before revealing the order's `display_id` to the storefront's transfer page.
 * Returns `404` for missing/canceled orders, missing/inactive transfer requests, or wrong tokens so
 * arbitrary `order_id` values cannot be probed.
 */
export async function POST(req: MedusaRequest<StorePreviewOrderTransferType>, res: MedusaResponse) {
  const parsed =
    req.validatedBody !== undefined
      ? { success: true as const, data: req.validatedBody }
      : StorePreviewOrderTransfer.safeParse(req.body);
  if (!parsed.success) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid transfer token.");
  }
  const { token } = parsed.data;
  const orderId = req.params.id;
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);

  const [{ data: orders }, { data: changes }] = (await Promise.all([
    query.graph({
      entity: "order",
      fields: ["id", "display_id", "status", "canceled_at", "is_draft_order"],
      filters: { id: orderId },
    }),
    query.graph({
      entity: "order_change",
      fields: [
        "id",
        "status",
        "change_type",
        "canceled_at",
        "confirmed_at",
        "declined_at",
        "actions.action",
        "actions.details",
      ],
      filters: {
        order_id: orderId,
        status: [OrderChangeStatus.REQUESTED],
      },
    }),
  ])) as [{ data: OrderRow[] }, { data: OrderChangeRow[] }];

  const order = orders[0];
  if (
    !order ||
    order.is_draft_order ||
    order.status === OrderStatus.CANCELED ||
    Boolean(order.canceled_at)
  ) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order transfer was not found.");
  }

  const matched = changes.some((change) => {
    if (
      change?.change_type !== "transfer" ||
      change.canceled_at ||
      change.confirmed_at ||
      change.declined_at
    ) {
      return false;
    }
    const action = (change.actions ?? []).find(
      (each) => each?.action === ChangeActionType.TRANSFER_CUSTOMER,
    );
    return tokenMatches(action?.details?.token, token);
  });

  if (!matched) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order transfer was not found.");
  }

  res.status(200).json({ order: { id: order.id, display_id: order.display_id ?? null } });
}
