"use client";

import type { Messages } from "@shopblok/i18n";
import { WishlistToggle } from "@shopblok/ui/molecules/wishlist-toggle";
import { useState } from "react";

export function WishlistToggleDemo({
  productTitle,
  copy,
  locale,
}: {
  productTitle: string;
  copy: Messages["molecules"]["wishlistToggle"];
  locale: string;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <WishlistToggle
        productTitle={productTitle}
        pressed={pressed}
        appearance="chip"
        overPicture
        copy={copy}
        locale={locale}
        onToggle={() => {
          const next = !pressed;
          setPressed(next);
          return { ok: true, action: next ? "added" : "removed" };
        }}
      />
      <WishlistToggle
        productTitle={productTitle}
        pressed={pressed}
        appearance="button"
        copy={copy}
        locale={locale}
        onToggle={() => {
          const next = !pressed;
          setPressed(next);
          return { ok: true, action: next ? "added" : "removed" };
        }}
      />
    </div>
  );
}
