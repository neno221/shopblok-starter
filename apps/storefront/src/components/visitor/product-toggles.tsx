// Shared per-product interactive toggles (M8 T123 CompareToggle; designed to also host T125
// WishlistToggle without adding a second island chunk).
// Returns `null` on SSR and initial hydration, or when no interactive feature is enabled, so static
// HTML and screenshots stay unchanged and toggles appear once hydrated.
"use client";

import type { Messages } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { CompareToggle } from "@shopblok/ui/molecules/compare-toggle";
import { useSyncExternalStore } from "react";
import { MAX_COMPARE, toggleCompareItem, useCompareList } from "../../lib/visitor/compare";

const subscribeNothing = () => () => {};
const isClient = () => true;
const isServer = () => false;

export type ProductTogglesProps = {
  market: string;
  locale: string;
  item: CompareItem;
  compare: boolean;
  appearance?: "chip" | "button";
  copy: Messages["molecules"]["compareToggle"];
  className?: string;
};

export function ProductToggles({
  market,
  locale,
  item,
  compare,
  appearance = "chip",
  copy,
  className,
}: ProductTogglesProps) {
  const mounted = useSyncExternalStore(subscribeNothing, isClient, isServer);
  const items = useCompareList(market);

  if (!mounted || !compare) return null;

  const pressed = items.some((entry) => entry.id === item.id);
  const full = !pressed && items.length >= MAX_COMPARE;

  return (
    <CompareToggle
      productTitle={item.title}
      pressed={pressed}
      count={items.length}
      max={MAX_COMPARE}
      full={full}
      appearance={appearance}
      copy={copy}
      locale={locale}
      onToggle={() => toggleCompareItem(market, item)}
      className={className}
    />
  );
}
