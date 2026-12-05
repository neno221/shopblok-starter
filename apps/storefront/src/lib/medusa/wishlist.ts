import "server-only";
import { getAuthHeaders } from "./cookies";
import { medusaRequest, MedusaRequestError } from "./sdk";

export const WISHLIST_MAX_ITEMS = 100;

export type WishlistItemDto = {
  productId: string;
  variantId: string | null;
  createdAt: string;
};

export type WishlistDto = {
  items: WishlistItemDto[];
  productIds: string[];
};

type WireWishlistItem = {
  product_id?: unknown;
  variant_id?: unknown;
  created_at?: unknown;
};

type WireWishlistResponse = {
  items?: WireWishlistItem[];
  product_ids?: unknown[];
};

function toWishlistDto(wire: WireWishlistResponse): WishlistDto {
  const items: WishlistItemDto[] = [];
  const seen = new Set<string>();
  for (const row of wire.items ?? []) {
    if (typeof row?.product_id !== "string" || row.product_id === "" || seen.has(row.product_id)) {
      continue;
    }
    seen.add(row.product_id);
    items.push({
      productId: row.product_id,
      variantId:
        typeof row.variant_id === "string" && row.variant_id !== "" ? row.variant_id : null,
      createdAt: typeof row.created_at === "string" ? row.created_at : "",
    });
  }
  const productIds = Array.isArray(wire.product_ids)
    ? wire.product_ids.filter((id): id is string => typeof id === "string" && id !== "")
    : items.map((item) => item.productId);
  return { items, productIds };
}

async function customerHeaders(): Promise<{ authorization: string }> {
  const headers = await getAuthHeaders();
  if (headers === undefined) throw new MedusaRequestError("Nobody is signed in", "rejected", 401);
  return headers;
}

/**
 * The signed-in customer's wishlist in the publishable key's sales channel, or `null` when
 * signed out. Never cached (per-customer state).
 */
export async function getCustomerWishlist(): Promise<WishlistDto | null> {
  const headers = await getAuthHeaders();
  if (headers === undefined) return null;
  try {
    const body = await medusaRequest((sdk) =>
      sdk.client.fetch<WireWishlistResponse>("/store/customers/me/wishlist", {
        headers,
      }),
    );
    return toWishlistDto(body);
  } catch (error) {
    if (error instanceof MedusaRequestError && error.kind === "rejected" && error.status === 401) {
      return null;
    }
    throw error;
  }
}

/** Adds a product (and optional variant) to the signed-in customer's wishlist. */
export async function addCustomerWishlistItem(
  productId: string,
  variantId?: string | null,
): Promise<WishlistDto> {
  const headers = await customerHeaders();
  const body = await medusaRequest((sdk) =>
    sdk.client.fetch<WireWishlistResponse>("/store/customers/me/wishlist/items", {
      method: "POST",
      headers,
      body: {
        product_id: productId,
        ...(variantId ? { variant_id: variantId } : {}),
      },
    }),
  );
  return toWishlistDto(body);
}

/** Removes a product from the signed-in customer's wishlist. */
export async function removeCustomerWishlistItem(productId: string): Promise<WishlistDto> {
  const headers = await customerHeaders();
  const body = await medusaRequest((sdk) =>
    sdk.client.fetch<WireWishlistResponse>(
      `/store/customers/me/wishlist/items/${encodeURIComponent(productId)}`,
      {
        method: "DELETE",
        headers,
      },
    ),
  );
  return toWishlistDto(body);
}

/** Merges guest wishlist items into the signed-in customer's wishlist on sign-in (D164). */
export async function mergeCustomerWishlist(
  items: readonly { productId: string; variantId?: string | null }[],
): Promise<WishlistDto> {
  const headers = await customerHeaders();
  const body = await medusaRequest((sdk) =>
    sdk.client.fetch<WireWishlistResponse>("/store/customers/me/wishlist/merge", {
      method: "POST",
      headers,
      body: {
        items: items.slice(0, WISHLIST_MAX_ITEMS).map((entry) => ({
          product_id: entry.productId,
          ...(entry.variantId ? { variant_id: entry.variantId } : {}),
        })),
      },
    }),
  );
  return toWishlistDto(body);
}
