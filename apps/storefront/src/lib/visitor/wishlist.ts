"use client";

import { useSyncExternalStore } from "react";

// D44, D164 (T125): a guest's wishlist in `localStorage` (`shopblok:wishlist`), functional storage
// that asks no consent (SPEC §11.4). Product-scoped (optional `variantId`), deduplicated, newest
// first, capped at 100 items, and validated on every read.

export const GUEST_WISHLIST_KEY = "shopblok:wishlist";
export const MAX_WISHLIST_ITEMS = 100;

const PRODUCT_ID_PATTERN = /^prod_[A-Za-z0-9]+$/;
const VARIANT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type GuestWishlistItem = {
  productId: string;
  variantId?: string;
  addedAt: number;
};

const EMPTY_ITEMS: readonly GuestWishlistItem[] = Object.freeze([]);
const EMPTY_IDS: readonly string[] = Object.freeze([]);

let cachedItems: readonly GuestWishlistItem[] | undefined;
let cachedIds: readonly string[] = EMPTY_IDS;
const listeners = new Set<() => void>();

export function isValidWishlistProductId(value: unknown): value is string {
  return typeof value === "string" && PRODUCT_ID_PATTERN.test(value);
}

function normalizeEntry(value: unknown): GuestWishlistItem | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (!isValidWishlistProductId(candidate.productId)) return null;
  const addedAt =
    typeof candidate.addedAt === "number" && Number.isFinite(candidate.addedAt)
      ? candidate.addedAt
      : 0;
  const variantId =
    typeof candidate.variantId === "string" && VARIANT_ID_PATTERN.test(candidate.variantId)
      ? candidate.variantId
      : undefined;
  return {
    productId: candidate.productId,
    ...(variantId === undefined ? {} : { variantId }),
    addedAt,
  };
}

function readFromStorage(): readonly GuestWishlistItem[] {
  if (typeof window === "undefined") return EMPTY_ITEMS;
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY);
    if (raw === null) return EMPTY_ITEMS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_ITEMS;
    const seen = new Set<string>();
    const valid: GuestWishlistItem[] = [];
    for (const entry of parsed) {
      const normalized = normalizeEntry(entry);
      if (normalized === null || seen.has(normalized.productId)) continue;
      seen.add(normalized.productId);
      valid.push(Object.freeze(normalized));
      if (valid.length >= MAX_WISHLIST_ITEMS) break;
    }
    return valid.length === 0 ? EMPTY_ITEMS : Object.freeze(valid);
  } catch {
    return EMPTY_ITEMS;
  }
}

function updateSnapshots(items: readonly GuestWishlistItem[]): readonly GuestWishlistItem[] {
  const frozen =
    items.length === 0
      ? EMPTY_ITEMS
      : Object.freeze(items.map((item) => Object.freeze({ ...item })));
  cachedItems = frozen;
  cachedIds = frozen.length === 0 ? EMPTY_IDS : Object.freeze(frozen.map((item) => item.productId));
  return frozen;
}

function writeToStorage(items: readonly GuestWishlistItem[]): readonly GuestWishlistItem[] {
  const frozen = updateSnapshots(items);
  if (typeof window !== "undefined") {
    try {
      if (frozen.length === 0) window.localStorage.removeItem(GUEST_WISHLIST_KEY);
      else window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(frozen));
    } catch {
      // Blocked or full storage: keep in-memory snapshot for this tab.
    }
  }
  emit();
  return frozen;
}

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== GUEST_WISHLIST_KEY) return;
  cachedItems = undefined;
  cachedIds = EMPTY_IDS;
  emit();
}

export function getGuestWishlistSnapshot(): readonly GuestWishlistItem[] {
  if (typeof window === "undefined") return EMPTY_ITEMS;
  if (cachedItems !== undefined) return cachedItems;
  return updateSnapshots(readFromStorage());
}

export function getServerWishlistSnapshot(): readonly GuestWishlistItem[] {
  return EMPTY_ITEMS;
}

export function readGuestWishlist(): readonly GuestWishlistItem[] {
  return getGuestWishlistSnapshot();
}

export function readGuestWishlistIds(): readonly string[] {
  getGuestWishlistSnapshot();
  return cachedIds;
}

export function subscribeGuestWishlist(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function useGuestWishlist(): readonly GuestWishlistItem[] {
  return useSyncExternalStore(
    subscribeGuestWishlist,
    getGuestWishlistSnapshot,
    getServerWishlistSnapshot,
  );
}

export type ToggleGuestWishlistResult =
  | { ok: true; action: "added" | "removed"; count: number; productIds: readonly string[] }
  | { ok: false; reason: "full" | "invalid"; count: number; productIds: readonly string[] };

export function toggleGuestWishlist(
  productId: string,
  variantId?: string | null,
): ToggleGuestWishlistResult {
  if (!isValidWishlistProductId(productId)) {
    const ids = readGuestWishlistIds();
    return { ok: false, reason: "invalid", count: ids.length, productIds: ids };
  }
  const current = getGuestWishlistSnapshot();
  if (current.some((entry) => entry.productId === productId)) {
    const next = writeToStorage(current.filter((entry) => entry.productId !== productId));
    return { ok: true, action: "removed", count: next.length, productIds: cachedIds };
  }
  if (current.length >= MAX_WISHLIST_ITEMS) {
    return { ok: false, reason: "full", count: current.length, productIds: cachedIds };
  }
  const normalizedVariant =
    typeof variantId === "string" && VARIANT_ID_PATTERN.test(variantId) ? variantId : undefined;
  const entry: GuestWishlistItem = {
    productId,
    ...(normalizedVariant === undefined ? {} : { variantId: normalizedVariant }),
    addedAt: Date.now(),
  };
  const next = writeToStorage([entry, ...current]);
  return { ok: true, action: "added", count: next.length, productIds: cachedIds };
}

export function clearGuestWishlist(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(GUEST_WISHLIST_KEY);
    } catch {
      // Ignore storage errors when clearing.
    }
  }
  if (cachedItems === EMPTY_ITEMS || (cachedItems === undefined && cachedIds === EMPTY_IDS)) {
    cachedItems = EMPTY_ITEMS;
    cachedIds = EMPTY_IDS;
    return;
  }
  updateSnapshots(EMPTY_ITEMS);
  emit();
}

export function resetGuestWishlistStore(): void {
  cachedItems = undefined;
  cachedIds = EMPTY_IDS;
}
