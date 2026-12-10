import {
  addToCartWorkflow,
  createCartWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { MedusaError, Modules } from "@medusajs/framework/utils";

/** Maximum quantity any cart line / variant may hold (matches storefront `MAX_LINE_QUANTITY`). */
export const MAX_LINE_QUANTITY = 99;

export type QuantityItem = {
  id?: string | null;
  variant_id?: string | null;
  quantity?: unknown;
};

/** Converts a Medusa number, numeric string, or BigNumber-like `{ numeric }` to a number. */
export function quantityOf(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? Number.NaN : Number(trimmed);
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value) && "numeric" in value) {
    const inner = (value as { numeric: unknown }).numeric;
    if (typeof inner === "number") return inner;
    if (typeof inner === "string") {
      const trimmed = inner.trim();
      return trimmed === "" ? Number.NaN : Number(trimmed);
    }
  }
  return Number.NaN;
}

/**
 * Enforces `<= MAX_LINE_QUANTITY` when creating a cart with items or adding line items onto an
 * existing cart (M9 LOG-16). Inside `addToCartWorkflow`, Medusa holds `acquireLockStep` on
 * `cart_id`, so concurrent adds are serialized and cannot race past the 99-unit cap.
 */
export function assertAddQuantitiesWithinCap(
  existing: readonly QuantityItem[],
  incoming: readonly QuantityItem[],
): void {
  const totalsByVariant = new Map<string, number>();
  for (const item of existing) {
    if (!item.variant_id) continue;
    const qty = quantityOf(item.quantity ?? 0);
    if (Number.isFinite(qty) && qty > 0) {
      totalsByVariant.set(item.variant_id, (totalsByVariant.get(item.variant_id) ?? 0) + qty);
    }
  }

  for (const item of incoming) {
    const qty = quantityOf(item.quantity ?? 1);
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QUANTITY) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Line item quantity must be an integer between 1 and ${MAX_LINE_QUANTITY}.`,
      );
    }
    if (!item.variant_id) continue;
    const next = (totalsByVariant.get(item.variant_id) ?? 0) + qty;
    if (next > MAX_LINE_QUANTITY) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `A cart line holds at most ${MAX_LINE_QUANTITY} units of a variant.`,
      );
    }
    totalsByVariant.set(item.variant_id, next);
  }
}

/**
 * Enforces `<= MAX_LINE_QUANTITY` when updating a cart line item's quantity (M9 LOG-16). `0` is
 * permitted because Medusa removes the line item when updated to 0.
 */
export function assertUpdateQuantityWithinCap(
  existing: readonly QuantityItem[],
  itemId: string,
  nextQuantity: unknown,
): void {
  if (nextQuantity === undefined) return;
  const qty = quantityOf(nextQuantity);
  if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty < 0 || qty > MAX_LINE_QUANTITY) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Line item quantity must be an integer between 0 and ${MAX_LINE_QUANTITY}.`,
    );
  }
  if (qty === 0) return;
  const target = existing.find((item) => item.id === itemId);
  const variantId = target?.variant_id;
  if (!variantId) return;
  let otherQty = 0;
  for (const item of existing) {
    if (item.id === itemId || item.variant_id !== variantId) continue;
    const itemQty = quantityOf(item.quantity ?? 0);
    if (Number.isFinite(itemQty) && itemQty > 0) otherQty += itemQty;
  }
  if (otherQty + qty > MAX_LINE_QUANTITY) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `A cart line holds at most ${MAX_LINE_QUANTITY} units of a variant.`,
    );
  }
}

// M9 LOG-16: atomic server-side cart line quantity cap (`<= 99`). `addToCartWorkflow` and
// `updateLineItemInCartWorkflow` both acquire a per-cart lock before running `hooks.validate`,
// eliminating the storefront's check-then-act TOCTOU race and protecting direct Store API callers.
createCartWorkflow.hooks.validate(async ({ input }) => {
  const items = (input.items ?? []) as QuantityItem[];
  if (items.length === 0) return;
  assertAddQuantitiesWithinCap([], items);
});

addToCartWorkflow.hooks.validate(async ({ input, cart }, { container }) => {
  const items = (input.items ?? []) as QuantityItem[];
  if (items.length === 0) return;
  const variantIds = Array.from(
    new Set(items.map((item) => item.variant_id).filter((id): id is string => Boolean(id))),
  );
  const existing =
    variantIds.length > 0
      ? await container
          .resolve(Modules.CART)
          .listLineItems(
            { cart_id: cart.id, variant_id: variantIds },
            { select: ["id", "variant_id", "quantity"] },
          )
      : [];
  assertAddQuantitiesWithinCap(existing as QuantityItem[], items);
});

updateLineItemInCartWorkflow.hooks.validate(async ({ input, cart }) => {
  if (input.update.quantity === undefined) return;
  const existing = (cart.items ?? []) as QuantityItem[];
  assertUpdateQuantityWithinCap(existing, input.item_id, input.update.quantity);
});
