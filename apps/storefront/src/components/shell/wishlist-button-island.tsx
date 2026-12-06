// D44, D164 (M8 T126): The header's wishlist link as a browser island. Mirrors `VisitorCartButton`
// (`lib/visitor/cart-button.tsx`), reading `visitor.wishlist.length` from the visitor store once
// hydrated and announcing subsequent changes politely. Imports `@shopblok/i18n/format` only via
// `WishlistButton`.
"use client";

import {
  WishlistButton,
  type WishlistButtonProps,
} from "@shopblok/ui/organisms/header/wishlist-button";
import { useState } from "react";
import { useVisitor } from "../../lib/visitor/use-visitor";

export type WishlistButtonIslandProps = Omit<WishlistButtonProps, "count" | "announce">;

export function WishlistButtonIsland(props: WishlistButtonIslandProps) {
  const visitor = useVisitor();
  const count = visitor === "unknown" ? undefined : visitor.wishlist.length;
  // Adjusted while rendering (the React docs' way of following a value), not in an effect.
  const [seen, setSeen] = useState<{ first?: number; changed: boolean }>({ changed: false });
  if (count !== undefined && seen.first === undefined) setSeen({ first: count, changed: false });
  else if (count !== undefined && !seen.changed && count !== seen.first)
    setSeen({ first: seen.first, changed: true });
  return <WishlistButton {...props} count={count} announce={seen.changed} />;
}
