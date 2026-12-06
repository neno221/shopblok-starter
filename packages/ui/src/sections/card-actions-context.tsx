// Ours (M8 T125): client context for per-card interactive actions inside dynamic islands.
"use client";

import type { ProductCard } from "@shopblok/registry/contracts";
import { createContext, useContext, type ReactNode } from "react";

export type ProductCardActions = (product: ProductCard) => ReactNode;

const CardActionsContext = createContext<ProductCardActions | undefined>(undefined);

/**
 * Provides a client-side `cardActions` renderer to descendant islands (such as
 * `ProductCollectionTabsPanels`) whose products are fetched dynamically in the browser.
 */
export function CardActionsProvider({
  value,
  children,
}: {
  value: ProductCardActions | undefined;
  children: ReactNode;
}) {
  return <CardActionsContext value={value}>{children}</CardActionsContext>;
}

export function useProductCardActions(): ProductCardActions | undefined {
  return useContext(CardActionsContext);
}
