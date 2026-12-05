import "server-only";
import { z } from "zod";
import { features } from "../cms/features";
import {
  WISHLIST_MAX_ITEMS,
  addCustomerWishlistItem,
  mergeCustomerWishlist,
  removeCustomerWishlistItem,
} from "../medusa/wishlist";
import { MedusaRequestError } from "../medusa/sdk";
import { action, ActionError, TooManyError } from "./action";
import { marketKey } from "./inputs";

const productId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const optionalVariantId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/)
  .nullish()
  .transform((value) => value || null);

export const addWishlistSchema = z.object({
  market: marketKey.optional(),
  productId,
  variantId: optionalVariantId,
});

export const removeWishlistSchema = z.object({
  market: marketKey.optional(),
  productId,
});

export const mergeWishlistSchema = z.object({
  market: marketKey.optional(),
  items: z
    .array(
      z.object({
        productId,
        variantId: optionalVariantId,
      }),
    )
    .max(WISHLIST_MAX_ITEMS),
});

async function assertWishlistEnabled(): Promise<void> {
  if (!(await features()).wishlist) {
    throw new ActionError("not-found", "wishlist off");
  }
}

function mapMedusaError(error: unknown): never {
  if (error instanceof MedusaRequestError) {
    if (error.status === 429) {
      throw new TooManyError(error.retryAfter ?? 60, error.message);
    }
    if (error.kind === "rejected" && error.status === 404) {
      throw new ActionError("not-found", error.message);
    }
    if (error.kind === "rejected" && error.status === 400) {
      throw new ActionError("rejected", error.message);
    }
    if (error.kind === "unreachable") {
      throw new ActionError("unavailable", error.message);
    }
  }
  throw error;
}

export const addWishlistHandler = action(
  addWishlistSchema,
  async ({ productId: id, variantId }) => {
    await assertWishlistEnabled();
    try {
      const dto = await addCustomerWishlistItem(id, variantId);
      return { productIds: dto.productIds };
    } catch (error) {
      return mapMedusaError(error);
    }
  },
  { auth: "customer" },
);

export const removeWishlistHandler = action(
  removeWishlistSchema,
  async ({ productId: id }) => {
    await assertWishlistEnabled();
    try {
      const dto = await removeCustomerWishlistItem(id);
      return { productIds: dto.productIds };
    } catch (error) {
      return mapMedusaError(error);
    }
  },
  { auth: "customer" },
);

export const mergeWishlistHandler = action(
  mergeWishlistSchema,
  async ({ items }) => {
    await assertWishlistEnabled();
    try {
      const dto = await mergeCustomerWishlist(items);
      return { productIds: dto.productIds };
    } catch (error) {
      return mapMedusaError(error);
    }
  },
  { auth: "customer" },
);
