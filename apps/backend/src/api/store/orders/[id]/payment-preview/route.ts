import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";

import { canReadOrder, ownerOfRow } from "../../../../../lib/payment-session-filter";
import { PREVIEW_KEY, sanitizePreview } from "../../../../../lib/stripe-token";

/**
 * `GET /store/orders/:id/payment-preview` (M6 D117, T100; M9 SEC-03): what the order was paid with,
 * as the receipt and the account's order page show it ("Visa ending in 4242"): the `payment_preview`
 * the cart kept, which Medusa copies to the order's metadata but its Store API leaves out of an
 * order. Only the preview, never the rest of the metadata (the ConfirmationToken). Registered
 * orders require the owning customer's session (`actor_type === "customer" && actor_id === owner`),
 * and guest orders require a storefront-signed call when `STOREFRONT_SIGNING_SECRET` (or
 * `deployEnv`) is set; anything else answers `404`.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = (await query.graph({
    entity: "order",
    fields: ["id", "customer_id", "customer.has_account", "metadata"],
    filters: { id: req.params.id },
  })) as {
    data: {
      id: string;
      customer_id?: string | null;
      customer?: { has_account?: boolean | null } | null;
      metadata?: Record<string, unknown> | null;
    }[];
  };
  const order = data[0];
  // Defense-in-depth alongside `guardOrderRead` in `middlewares.ts` so standalone route calls stay guarded.
  if (order === undefined || !canReadOrder({ owner: ownerOfRow(order) }, req))
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Order with id: ${req.params.id} was not found`,
    );
  res.json({ preview: sanitizePreview(order.metadata?.[PREVIEW_KEY]) });
}
