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

// eslint-disable-next-line no-control-regex
const BAD = /[\x00-\x1f\x7f\\\s]/;
const hasWin = () => typeof window !== "undefined";
const isStr = (v: unknown): v is string => typeof v === "string";
const isPos = (v: unknown): v is number => typeof v === "number" && v > 0;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** Validates a stored relative path (`0`), http(s)/png image (`1`), or https/png image (`2`). */
export function isSafeUrl(value: unknown, mode: 0 | 1 | 2): value is string {
  if (!isStr(value) || BAD.test(value)) return false;
  if (value[0] === "/") return value[1] !== "/" && !/%(?:2f|5c)/i.test(value);
  return (
    mode > 0 &&
    (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value) ||
      (mode > 1 ? value.startsWith("https://") && value.length > 8 : /^https?:\/\/./i.test(value)))
  );
}

/**
 * A stored link: this site's path, or `https://`, which a market on its own domain has
 * (bug audit 2026-12-19, H17). Not the data picture that mode 2 also takes.
 */
export function isSafeHref(value: unknown): value is string {
  return isSafeUrl(value, 2) && !value.startsWith("data:");
}

export function isStoredCompareItem(value: unknown): value is CompareItem {
  if (!isObj(value) || !isStr(value.id) || !value.id || !isStr(value.title) || !value.title)
    return false;
  if (!isSafeHref(value.href)) return false;
  const img = value.image;
  return (
    img === undefined ||
    (isObj(img) && isSafeUrl(img.src, 1) && isStr(img.alt) && isPos(img.width) && isPos(img.height))
  );
}

function sanitizeCompareItem({ id, title, href, image }: CompareItem): CompareItem {
  const out: CompareItem = { id, title, href };
  if (image)
    out.image = { src: image.src, alt: image.alt, width: image.width, height: image.height };
  return out;
}

function readFromStorage(market: string): readonly CompareItem[] {
  if (!hasWin()) return EMPTY;
  try {
    const raw = window.localStorage.getItem(compareStorageKey(market));
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const valid: CompareItem[] = [];
    for (const entry of parsed) {
      if (!isStoredCompareItem(entry) || valid.some((x) => x.id === entry.id)) continue;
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
  if (hasWin()) {
    try {
      const ls = window.localStorage;
      const key = compareStorageKey(market);
      if (frozen.length === 0) ls.removeItem(key);
      else ls.setItem(key, JSON.stringify(frozen));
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
  if (event.key === null) snapshots.clear();
  else if (!event.key.startsWith(KEY_PREFIX)) return;
  else snapshots.delete(event.key.slice(KEY_PREFIX.length));
  emit();
}

export function getCompareItems(market: string): readonly CompareItem[] {
  if (!hasWin()) return EMPTY;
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
  if (listeners.size === 0 && hasWin()) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && hasWin()) window.removeEventListener("storage", onStorage);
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
  const current = getCompareItems(market);
  if (isStoredCompareItem(item)) {
    const next = current.filter((x) => x.id !== item.id);
    const removed = next.length !== current.length;
    if (removed || current.length < MAX_COMPARE) {
      return {
        ok: true,
        action: removed ? "removed" : "added",
        count: writeToStorage(market, removed ? next : [...current, item]).length,
      };
    }
  }
  return { ok: false, reason: "full", count: current.length };
}

export function removeCompareItem(market: string, id: string): void {
  const current = getCompareItems(market);
  const next = current.filter((x) => x.id !== id);
  if (next.length !== current.length) writeToStorage(market, next);
}

export function clearCompareItems(market: string): void {
  if (getCompareItems(market).length > 0) writeToStorage(market, EMPTY);
}

export function resetCompareStore(): void {
  snapshots.clear();
}
