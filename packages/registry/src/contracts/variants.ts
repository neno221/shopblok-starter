import { z } from "zod";
import {
  COLLECTION_PICTURE_DESIGNS,
  firstVariant,
  VARIANTS,
  type Family,
  type VariantOf,
} from "./variants-data";

export { COLLECTION_PICTURE_DESIGNS, firstVariant, VARIANTS, type Family, type VariantOf };

/** A family's variant as a contract's field: one of its values (D99). */
export const variantEnum = <F extends Family>(family: F) =>
  z.enum(VARIANTS[family] as unknown as readonly [VariantOf<F>, ...VariantOf<F>[]]);

/**
 * D99's rule for a variant that needs content the family's first does not (the hero's collections
 * for `collection-switcher`): the view model's field is optional in the family's one contract, and
 * this refuses a view model whose `variant` is one of `needs`' keys and lacks a field it names. A
 * contract adds it with `.superRefine(variantNeeds({ "collection-switcher": ["collections"] }))`.
 */
export function variantNeeds<V extends string>(
  needs: Partial<Record<V, readonly string[]>>,
): (value: { variant?: string | undefined }, context: z.RefinementCtx) => void {
  return (value, context) => {
    if (value.variant === undefined) return;
    // An own key only: `toString` must not read `Object.prototype` (PR 116 review, item 6).
    const fields = Object.hasOwn(needs, value.variant) ? needs[value.variant as V] : undefined;
    for (const field of fields ?? []) {
      if ((value as Record<string, unknown>)[field] === undefined)
        context.addIssue({
          code: "custom",
          path: [field],
          message: `the "${value.variant}" variant needs ${field}`,
        });
    }
  };
}
