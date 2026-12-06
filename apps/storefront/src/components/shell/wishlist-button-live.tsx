// Lazy-loaded post-hydration wishlist header badge (D168, M8 T126) so `WishlistButton`,
// `HeartIcon`, and `@shopblok/i18n/format` stay out of `[market]/layout.tsx`'s first-load JS.
"use client";

import {
  WishlistButton,
  type WishlistButtonProps,
} from "@shopblok/ui/organisms/header/wishlist-button";

export function WishlistButtonLive(props: WishlistButtonProps) {
  return <WishlistButton {...props} />;
}

WishlistButtonLive.displayName = "shopblok:wishlist-button-live";
