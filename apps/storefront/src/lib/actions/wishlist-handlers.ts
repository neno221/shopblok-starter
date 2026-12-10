import "server-only";
import type { VariantOf, WishlistEntry } from "@shopblok/registry/contracts";
import { redirect } from "next/navigation";
import { z } from "zod";
import { messagesFor } from "../../i18n/market-messages";
import { features } from "../cms/features";
import { cmsOrNull } from "../cms/read";
import { readTemplates, templatesFrom } from "../cms/templates";
import { leaveFlash } from "../flash";
import { getMarketContext } from "../market-context";
import {
  WISHLIST_MAX_ITEMS,
  addCustomerWishlistItem,
  mergeCustomerWishlist,
  removeCustomerWishlistItem,
} from "../medusa/wishlist";
import { MedusaRequestError } from "../medusa/sdk";
import { checkActionLimit } from "../security/route-limit";
import { resolveWishlistEntries } from "../wishlist-page";
import { action, ActionError, formDataToObject, TooManyError, type ActionResult } from "./action";
import { addToCartAction } from "./cart-handlers";
import { marketKey } from "./inputs";

const productId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const guestProductId = z.string().regex(/^prod_[A-Za-z0-9]+$/);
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

export const renderGuestWishlistSchema = z.object({
  market: marketKey,
  items: z
    .array(
      z.object({
        productId: guestProductId,
        variantId: optionalVariantId,
      }),
    )
    .max(WISHLIST_MAX_ITEMS),
});

async function assertWishlistEnabled(marketKey?: string): Promise<void> {
  const context = marketKey === undefined ? null : await getMarketContext(marketKey);
  const enabled = await features(
    context === null ? undefined : { market: context.market, draft: false },
  );
  if (!enabled.wishlist) {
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
  async ({ market, productId: id, variantId }) => {
    await assertWishlistEnabled(market);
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
  async ({ market, productId: id }) => {
    await assertWishlistEnabled(market);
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
  async ({ market, items }) => {
    await assertWishlistEnabled(market);
    try {
      const dto = await mergeCustomerWishlist(items);
      return { productIds: dto.productIds };
    } catch (error) {
      return mapMedusaError(error);
    }
  },
  { auth: "customer" },
);

export type GuestWishlistAnswer = {
  variant: VariantOf<"wishlist">;
  items: WishlistEntry[];
};

/**
 * Resolves live products for a guest browser's `localStorage` wishlist in the market's region and
 * language. Returns `null` when `features.wishlist` is off, the input is invalid, or the caller is
 * over the per-IP rate limit (M9 T133, SEC-06).
 */
export async function renderGuestWishlistHandler(
  market: unknown,
  items: unknown,
): Promise<GuestWishlistAnswer | null> {
  if (!checkActionLimit("guest-wishlist").allowed) return null;
  const parsed = renderGuestWishlistSchema.safeParse({ market, items });
  if (!parsed.success) return null;
  const context = await getMarketContext(parsed.data.market);
  if (context === null) return null;
  const enabled = await features({ market: context.market, draft: false });
  if (!enabled.wishlist) return null;
  const messages = await messagesFor(context.market);
  const [templatesDoc, entries] = await Promise.all([
    cmsOrNull(readTemplates({ market: context.market, draft: false }), "wishlist: default layout"),
    resolveWishlistEntries(parsed.data.items, context, messages),
  ]);
  return {
    variant: templatesFrom(templatesDoc).wishlist,
    items: entries,
  };
}

const go = (url: string): never => redirect(url as Parameters<typeof redirect>[0]);

function assertWishlistReturnPath(returnPath: string): "/wishlist" | "/account/wishlist" {
  if (returnPath !== "/wishlist" && returnPath !== "/account/wishlist") {
    throw new ActionError("rejected", "invalid returnPath");
  }
  return returnPath;
}

async function redirectBackWithFlash(path: string, result: ActionResult<unknown>): Promise<never> {
  if (result.ok) return go(path);
  const errors: Record<string, string> = {};
  for (const [name, kind] of Object.entries(result.errors)) {
    if (kind !== undefined) errors[name] = kind;
  }
  const key = await leaveFlash(path, {
    ...(result.form === undefined ? {} : { form: result.form }),
    ...(result.retryAfter === undefined ? {} : { retryAfter: result.retryAfter }),
    errors,
  });
  return go(`${path}?f=${key}`);
}

export async function removeWishlistFromPageHandler(
  market: string,
  returnPath: "/wishlist" | "/account/wishlist",
  data: FormData,
): Promise<never> {
  const safePath = assertWishlistReturnPath(returnPath);
  const context = await getMarketContext(market);
  const target = context === null ? "/" : context.url(safePath);
  const result = await removeWishlistHandler({ ...formDataToObject(data), market });
  if (!result.ok) return redirectBackWithFlash(target, result);
  return go(target);
}

export async function addWishlistItemToCartHandler(
  market: string,
  returnPath: "/wishlist" | "/account/wishlist",
  data: FormData,
): Promise<never> {
  const safePath = assertWishlistReturnPath(returnPath);
  const context = await getMarketContext(market);
  const backTarget = context === null ? "/" : context.url(safePath);
  const cartTarget = context === null ? "/" : context.url("/cart");
  const result = await addToCartAction({ ...formDataToObject(data), market });
  if (!result.ok) return redirectBackWithFlash(backTarget, result);
  return go(cartTarget);
}
