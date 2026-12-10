"use client";

import type { CompareItem } from "@shopblok/registry/contracts";
import { useSyncExternalStore } from "react";
import { MAX_COMPARE } from "../compare-limit";

export { MAX_COMPARE };

const KEY_PREFIX = "shopblok:compare:";
const EMPTY: readonly CompareItem[] = Object.freeze([]);
const snapshots = new Map<string, readonly CompareItem[]>();
const listeners = new Set<() => void>();

export function compareStorageKey(market: string): string {
  return `${KEY_PREFIX}${market}`;
}

function isSafePath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//");
}

function isSafeImageSrc(value: unknown): value is string {
  return (
    isSafePath(value) ||
    (typeof value === "string" &&
      (/^https?:\/\//i.test(value) || value.startsWith("data:image/png;base64,")))
  );
}

export function isStoredCompareItem(value: unknown): value is CompareItem {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || candidate.id.length === 0) return false;
  if (typeof candidate.title !== "string" || candidate.title.length === 0) return false;
  if (!isSafePath(candidate.href)) return false;
  if (candidate.image !== undefined) {
    if (typeof candidate.image !== "object" || candidate.image === null) return false;
    const img = candidate.image as Record<string, unknown>;
    if (
      !isSafeImageSrc(img.src) ||
      typeof img.alt !== "string" ||
      typeof img.width !== "number" ||
      img.width <= 0 ||
      typeof img.height !== "number" ||
      img.height <= 0
    ) {
      return false;
    }
  }
  return true;
}

function sanitizeCompareItem(item: CompareItem): CompareItem {
  return {
    id: item.id,
    title: item.title,
    href: item.href,
    ...(item.image === undefined
      ? {}
      : {
          image: {
            src: item.image.src,
            alt: item.image.alt,
            width: item.image.width,
            height: item.image.height,
          },
        }),
  };
}

function readFromStorage(market: string): readonly CompareItem[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(compareStorageKey(market));
    if (raw === null) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const seen = new Set<string>();
    const valid: CompareItem[] = [];
    for (const entry of parsed) {
      if (!isStoredCompareItem(entry) || seen.has(entry.id)) continue;
      seen.add(entry.id);
      valid.push(sanitizeCompareItem(entry));
      if (valid.length >= MAX_COMPARE) break;
    }
    return valid.length === 0 ? EMPTY : Object.freeze(valid);
  } catch {
    return EMPTY;
  }
}

function writeToStorage(market: string, items: readonly CompareItem[]): readonly CompareItem[] {
  const frozen = items.length === 0 ? EMPTY : Object.freeze(items.map(sanitizeCompareItem));
  snapshots.set(market, frozen);
  if (typeof window !== "undefined") {
    try {
      const key = compareStorageKey(market);
      if (frozen.length === 0) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(frozen));
    } catch {
      // Blocked or full storage: keep the in-memory snapshot for this tab.
    }
  }
  emit();
  return frozen;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key === null) {
    snapshots.clear();
    emit();
    return;
  }
  if (!event.key.startsWith(KEY_PREFIX)) return;
  const market = event.key.slice(KEY_PREFIX.length);
  snapshots.delete(market);
  emit();
}

export function getCompareItems(market: string): readonly CompareItem[] {
  if (typeof window === "undefined") return EMPTY;
  const cached = snapshots.get(market);
  if (cached !== undefined) return cached;
  const loaded = readFromStorage(market);
  snapshots.set(market, loaded);
  return loaded;
}

export function getCompareServerSnapshot(): readonly CompareItem[] {
  return EMPTY;
}

export function subscribeCompare(listener: () => void): () => void {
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

export function useCompareList(market: string): readonly CompareItem[] {
  return useSyncExternalStore(
    subscribeCompare,
    () => getCompareItems(market),
    getCompareServerSnapshot,
  );
}

export type ToggleCompareResult =
  | { ok: true; action: "added" | "removed"; count: number }
  | { ok: false; reason: "full"; count: number };

export function toggleCompareItem(market: string, item: CompareItem): ToggleCompareResult {
  if (!isStoredCompareItem(item)) {
    return { ok: false, reason: "full", count: getCompareItems(market).length };
  }
  const current = getCompareItems(market);
  if (current.some((existing) => existing.id === item.id)) {
    const next = writeToStorage(
      market,
      current.filter((existing) => existing.id !== item.id),
    );
    return { ok: true, action: "removed", count: next.length };
  }
  if (current.length >= MAX_COMPARE) {
    return { ok: false, reason: "full", count: current.length };
  }
  const next = writeToStorage(market, [...current, item]);
  return { ok: true, action: "added", count: next.length };
}

export function removeCompareItem(market: string, id: string): void {
  const current = getCompareItems(market);
  if (!current.some((item) => item.id === id)) return;
  writeToStorage(
    market,
    current.filter((item) => item.id !== id),
  );
}

export function clearCompareItems(market: string): void {
  if (getCompareItems(market).length === 0) return;
  writeToStorage(market, EMPTY);
}

export function resetCompareStore(): void {
  snapshots.clear();
}
