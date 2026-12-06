// D44, D164, D168 (M8 T126): The header's wishlist link as a browser island. Renders the server
// placeholder `children` until `useVisitor` hydrates, then lazy-loads `WishlistButtonLive` so the
// shared layout's first-load JS keeps its >= 3 KB headroom.
"use client";

import type { WishlistButtonProps } from "@shopblok/ui/organisms/header/wishlist-button";
import { lazy, Suspense, type ReactNode } from "react";
import { useSeenCount } from "../../lib/visitor/use-seen-count";

const LazyWishlistButton = lazy(() =>
  import("./wishlist-button-live").then((mod) => ({ default: mod.WishlistButtonLive })),
);

export type WishlistButtonIslandProps = Omit<WishlistButtonProps, "count" | "announce"> & {
  children: ReactNode;
};

export function WishlistButtonIsland({ children, ...props }: WishlistButtonIslandProps) {
  const [count, announce] = useSeenCount((visitor) => visitor.wishlist.length);
  if (count === undefined) return <>{children}</>;
  return (
    <Suspense fallback={children}>
      <LazyWishlistButton {...props} count={count} announce={announce} />
    </Suspense>
  );
}
