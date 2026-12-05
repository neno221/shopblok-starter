// M8 T123: Syncs localStorage when a shopper clicks a server-rendered Remove `<Link>` on `/compare`
// so the CompareTray does not retain the removed product on subsequent navigation.
"use client";

import { useEffect } from "react";
import { removeCompareItem } from "../../lib/visitor/compare";

export function CompareRemoveSync({ market }: { market: string }) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>(
        '[data-slot="compare-remove"][data-product-id]',
      );
      const id = link?.dataset.productId;
      if (id) removeCompareItem(market, id);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [market]);

  return null;
}
