// M8 T123 (D165, D171): Site-wide sticky CompareTray island.
// Hidden on `/compare` and when zero items are chosen; lazy-loads `@shopblok/ui/organisms/compare-tray`
// only once a shopper selects at least one product so routes without active comparisons pay zero tray
// bundle cost on first load.
"use client";

import type { Messages } from "@shopblok/i18n";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import {
  clearCompareItems,
  MAX_COMPARE,
  removeCompareItem,
  useCompareList,
} from "../../lib/visitor/compare";

const LazyCompareTray = dynamic(
  () => import("@shopblok/ui/organisms/compare-tray").then((mod) => ({ default: mod.CompareTray })),
  { ssr: false },
);

export type CompareTrayIslandProps = {
  market: string;
  locale: string;
  comparePath: string;
  copy: Messages["organisms"]["compareTray"];
  prefetch?: boolean | null;
};

function isCompareRoute(pathname: string | null, comparePath: string): boolean {
  if (pathname === null) return false;
  return pathname === comparePath || pathname === "/compare" || pathname.endsWith("/compare");
}

export function CompareTrayIsland({
  market,
  locale,
  comparePath,
  copy,
  prefetch,
}: CompareTrayIslandProps) {
  const pathname = usePathname();
  const items = useCompareList(market);

  const onRemove = useCallback(
    (id: string) => {
      removeCompareItem(market, id);
    },
    [market],
  );

  const onClear = useCallback(() => {
    clearCompareItems(market);
  }, [market]);

  if (items.length === 0 || isCompareRoute(pathname, comparePath)) return null;

  const ids = items.map((item) => encodeURIComponent(item.id)).join(",");
  const compareHref = `${comparePath}?ids=${ids}`;

  return (
    <LazyCompareTray
      items={[...items]}
      max={MAX_COMPARE}
      compareHref={compareHref}
      copy={copy}
      locale={locale}
      onRemove={onRemove}
      onClear={onClear}
      prefetch={prefetch}
    />
  );
}
