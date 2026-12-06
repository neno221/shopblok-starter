import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk";

import {
  WISHLIST_MAX_ITEMS,
  prepareWishlistMergeAdditions,
  type WishlistMergeCandidate,
} from "../../lib/wishlist";
import { WISHLIST_MODULE, type WishlistModuleService } from "../../modules/wishlist";

export type MergeWishlistInput = {
  customer_id: string;
  sales_channel_id: string;
  sales_channel_ids?: string[];
  items: WishlistMergeCandidate[];
};

const filterMergeProductsStep = createStep(
  "filter-merge-products",
  async (input: MergeWishlistInput, { container }) => {
    const uniqueIds = [
      ...new Set(input.items.map((entry) => entry.product_id.trim()).filter(Boolean)),
    ].slice(0, WISHLIST_MAX_ITEMS);

    if (uniqueIds.length === 0) {
      return new StepResponse({
        customer_id: input.customer_id,
        sales_channel_id: input.sales_channel_id,
        candidates: [] as { product_id: string; variant_id: string | null }[],
      });
    }

    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    const { data: products } = (await query.graph({
      entity: "product",
      fields: ["id", "status", "sales_channels.id", "variants.id"],
      filters: { id: uniqueIds },
      pagination: { skip: 0, take: uniqueIds.length },
    })) as {
      data: {
        id: string;
        status?: string;
        sales_channels?: ({ id?: string } | null)[] | null;
        variants?: ({ id?: string } | null)[] | null;
      }[];
    };

    const allowedChannels = new Set(
      input.sales_channel_ids && input.sales_channel_ids.length > 0
        ? input.sales_channel_ids
        : [input.sales_channel_id],
    );

    const validProducts = new Map<string, Set<string>>();
    for (const product of products) {
      if (!product || product.status !== "published") continue;
      const inChannel = (product.sales_channels ?? []).some(
        (channel) => channel?.id && allowedChannels.has(channel.id),
      );
      if (!inChannel) continue;
      validProducts.set(
        product.id,
        new Set((product.variants ?? []).flatMap((variant) => (variant?.id ? [variant.id] : []))),
      );
    }

    const candidates: { product_id: string; variant_id: string | null }[] = [];
    for (const entry of input.items) {
      const productId = entry.product_id.trim();
      const variantSet = validProducts.get(productId);
      if (!variantSet) continue;
      const rawVariant =
        typeof entry.variant_id === "string" && entry.variant_id.trim() !== ""
          ? entry.variant_id.trim()
          : null;
      candidates.push({
        product_id: productId,
        variant_id: rawVariant && variantSet.has(rawVariant) ? rawVariant : null,
      });
    }

    return new StepResponse({
      customer_id: input.customer_id,
      sales_channel_id: input.sales_channel_id,
      candidates,
    });
  },
);

const mergeWishlistItemsStep = createStep(
  "merge-wishlist-items",
  async (
    input: {
      customer_id: string;
      sales_channel_id: string;
      candidates: { product_id: string; variant_id: string | null }[];
    },
    { container },
  ) => {
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    const wishlist = await wishlistService.getOrCreateWishlist(
      input.customer_id,
      input.sales_channel_id,
    );

    const existing = await wishlistService.listWishlistItems(
      { wishlist_id: wishlist.id },
      { take: null, select: ["id", "product_id"] },
    );
    const existingIds = new Set(existing.map((row) => row.product_id));
    const additions = prepareWishlistMergeAdditions(existingIds, input.candidates);

    const createdIds: string[] = [];
    if (additions.length > 0) {
      // Insert oldest-to-newest with distinct timestamps so newest-first order is preserved.
      const baseTimeMs = Date.now() + additions.length;
      const reversed = [...additions].reverse();
      for (let index = 0; index < reversed.length; index += 1) {
        const entry = reversed[index]!;
        const createdAt = new Date(baseTimeMs + index);
        try {
          type WishlistItemCreateInput = Parameters<
            WishlistModuleService["createWishlistItems"]
          >[0][number] & {
            created_at?: Date;
          };
          const rows: WishlistItemCreateInput[] = [
            {
              wishlist_id: wishlist.id,
              product_id: entry.product_id,
              variant_id: entry.variant_id,
              created_at: createdAt,
            },
          ];
          const [created] = await wishlistService.createWishlistItems(rows);
          if (created) createdIds.push(created.id);
        } catch (error) {
          const code = (error as { code?: unknown } | null)?.code;
          if (code !== "23505") throw error;
        }
      }
    }

    const snapshot = await wishlistService.listOrderedSnapshot(wishlist.id);
    return new StepResponse(snapshot, createdIds);
  },
  async (createdIds, { container }) => {
    if (!createdIds || createdIds.length === 0) return;
    const wishlistService = container.resolve<WishlistModuleService>(WISHLIST_MODULE);
    await wishlistService.deleteWishlistItems(createdIds);
  },
);

export const mergeWishlistWorkflow = createWorkflow(
  "merge-wishlist",
  (input: MergeWishlistInput) => {
    const filtered = filterMergeProductsStep(input);
    const result = mergeWishlistItemsStep(filtered);
    return new WorkflowResponse(result);
  },
);
