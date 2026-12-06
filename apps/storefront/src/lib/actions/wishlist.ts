"use server";

import {
  addWishlistHandler,
  addWishlistItemToCartHandler,
  mergeWishlistHandler,
  removeWishlistFromPageHandler,
  removeWishlistHandler,
  renderGuestWishlistHandler,
} from "./wishlist-handlers";

export async function addWishlistAction(input: {
  market?: string;
  productId: string;
  variantId?: string | null;
}) {
  return addWishlistHandler(input);
}

export async function removeWishlistAction(input: { market?: string; productId: string }) {
  return removeWishlistHandler(input);
}

export async function mergeWishlistAction(input: {
  market?: string;
  items: { productId: string; variantId?: string | null }[];
}) {
  return mergeWishlistHandler(input);
}

export async function renderGuestWishlist(market: string, items: unknown) {
  return renderGuestWishlistHandler(market, items);
}

export async function removeWishlistFromPage(
  market: string,
  returnPath: "/wishlist" | "/account/wishlist",
  data: FormData,
) {
  return removeWishlistFromPageHandler(market, returnPath, data);
}

export async function addWishlistItemToCart(
  market: string,
  returnPath: "/wishlist" | "/account/wishlist",
  data: FormData,
) {
  return addWishlistItemToCartHandler(market, returnPath, data);
}
