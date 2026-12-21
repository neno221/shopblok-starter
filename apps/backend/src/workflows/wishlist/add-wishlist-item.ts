import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk";

import { isUniqueViolation } from "../../lib/db-errors";
import {
  WISHLIST_MAX_ITEMS,
  toPublicWishlistItem,
  type WishlistItemDto,
  type WishlistItemRow,
} from "../../lib/wishlist";
import { WISHLIST_MODULE, type WishlistModuleService } from "../../modules/wishlist";

export type AddWishlistItemInput = {
  customer_id: string;
  sales_channel_id: string;
  sales_channel_ids?: string[];
  product_id: string;
  variant_id?: string | null;
};

type ValidatedAddInput = {
  customer_id: string;
  sales_channel_id: string;
  product_id: string;
  variant_id: string | null;
};

type AddItemCompensation =
  | { kind: "created"; id: string }
  | { kind: "updated"; id: string; previousVariantId: string | null }
  | { kind: "noop" };

const validateWishlistProductStep = createStep(
  "validate-wishlist-product",
  async (input: AddWishlistItemInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const { data: products } = (await query.graph({
      entity: "product",
      fields: ["id", "status", "sales_channels.id", "variants.id"],
      filters: { id: input.product_id },
      pagination: { skip: 0, take: 1 },
    })) as {
      data: {
        id: string;
        status?: string;
        sales_channels?: ({ id?: string } | null)[] | null;
        variants?: ({ id?: string } | null)[] | null;
      }[];
    };

    const product = products[0];
    if (!product || product.status !== "published") {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Product with id: ${input.product_id} was not found`,
      );
    }

    const allowedChannels = new Set(
      input.sales_channel_ids && input.sales_channel_ids.length > 0
        ? input.sales_channel_ids
        : [input.sales_channel_id],
    );
    const inChannel = (product.sales_channels ?? []).some(
      (channel) => channel?.id && allowedChannels.has(channel.id),
    );
    if (!inChannel) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Product with id: ${input.product_id} was not found`,
      );
    }

    let variantId: string | null = null;
    if (typeof input.variant_id === "string" && input.variant_id.trim() !== "") {
      const candidate = input.variant_id.trim();
      const hasVariant = (product.variants ?? []).some((variant) => variant?.id === candidate);
      if (!hasVariant) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `Variant with id: ${candidate} was not found`,
        );
      }
      variantId = candidate;
    }

    const validated: ValidatedAddInput = {
      customer_id: input.customer_id,
      sales_channel_id: input.sales_channel_id,
      product_id: input.product_id,
      variant_id: variantId,
    };
    return new StepResponse(validated);
  },
);

/** The item is already there: it takes the variant this request names, if it names another. */
async function keepExistingItem(
  wishlistService: WishlistModuleService,
  row: WishlistItemRow,
  variantId: string | null,
): Promise<{ targetItem: WishlistItemDto; compensation: AddItemCompensation }> {
  if (variantId === null || row.variant_id === variantId) {
    return { targetItem: toPublicWishlistItem(row), compensation: { kind: "noop" } };
  }
  await wishlistService.updateWishlistItems({ id: row.id, variant_id: variantId });
  return {
    targetItem: toPublicWishlistItem({ ...row, variant_id: variantId }),
    compensation: { kind: "updated", id: row.id, previousVariantId: row.variant_id },
  };
}

const addWishlistItemStep = createStep(
  "add-wishlist-item",
  async (input: ValidatedAddInput, { container }) => {
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    const wishlist = await wishlistService.getOrCreateWishlist(
      input.customer_id,
      input.sales_channel_id,
    );

    const existing = await wishlistService.listWishlistItems(
      { wishlist_id: wishlist.id, product_id: input.product_id },
      { take: 1, select: ["id", "product_id", "variant_id", "created_at"] },
    );

    let compensation: AddItemCompensation = { kind: "noop" };
    let targetItem: WishlistItemDto;

    if (existing[0]) {
      ({ targetItem, compensation } = await keepExistingItem(
        wishlistService,
        existing[0] as unknown as WishlistItemRow,
        input.variant_id,
      ));
    } else {
      const activeItems = await wishlistService.listWishlistItems(
        { wishlist_id: wishlist.id },
        { take: null, select: ["id"] },
      );
      if (activeItems.length >= WISHLIST_MAX_ITEMS) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Wishlist limit reached (${WISHLIST_MAX_ITEMS} items max).`,
        );
      }

      try {
        const created = await wishlistService.createWishlistItems({
          wishlist_id: wishlist.id,
          product_id: input.product_id,
          variant_id: input.variant_id,
        });
        compensation = { kind: "created", id: created.id };
        targetItem = toPublicWishlistItem(created as unknown as WishlistItemRow);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const raced = await wishlistService.listWishlistItems(
          { wishlist_id: wishlist.id, product_id: input.product_id },
          { take: 1, select: ["id", "product_id", "variant_id", "created_at"] },
        );
        if (!raced[0]) throw error;
        ({ targetItem, compensation } = await keepExistingItem(
          wishlistService,
          raced[0] as unknown as WishlistItemRow,
          input.variant_id,
        ));
      }
    }

    const snapshot = await wishlistService.listOrderedSnapshot(wishlist.id);
    return new StepResponse(
      { item: targetItem, items: snapshot.items, product_ids: snapshot.product_ids },
      compensation,
    );
  },
  async (compensation, { container }) => {
    if (!compensation || compensation.kind === "noop") return;
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    if (compensation.kind === "created") {
      await wishlistService.deleteWishlistItems([compensation.id]);
    } else if (compensation.kind === "updated") {
      await wishlistService.updateWishlistItems({
        id: compensation.id,
        variant_id: compensation.previousVariantId,
      });
    }
  },
);

export const addWishlistItemWorkflow = createWorkflow(
  "add-wishlist-item",
  (input: AddWishlistItemInput) => {
    const validated = validateWishlistProductStep(input);
    const result = addWishlistItemStep(validated);
    return new WorkflowResponse(result);
  },
);
