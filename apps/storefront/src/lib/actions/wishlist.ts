"use server";

import {
  addWishlistHandler,
  mergeWishlistHandler,
  removeWishlistHandler,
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
