// Ours (T80, SETUP.md "Hero variants and the transparent header (T80)"; M5 plan §1a, D100, D102).
// The `collection-switcher` hero's island: its collections as Base UI tabs, each tab's panel the
// collection's picture and the way into its listing. The arrow keys move between the tabs and show
// each one's panel as it is reached (automatic activation: a panel is one picture and one link, so
// it is there at once); nothing changes by itself (D100, WCAG 2.2.2). The tab list is named by the
// hero's heading. Without scripts, and until this module has loaded, the section draws its list of
// the collections' links instead (`collection-switcher.tsx`), which a crawler reads too; drawn, the
// tabs hide that list through the section's `:has()` rule. Loaded by `next/dynamic` in
// `collection-switcher-island.tsx`, so its code is no route's first load (D102): its `displayName`
// is the marker `first-load.ts`' `keptOut` finds its chunk by.
"use client";

import type { HeroCollection } from "@shopblok/registry/contracts";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@shopblok/ui/primitives/tabs";
import { CollectionPanel } from "./collection-panel";

type HeroCollectionTabsProps = {
  collections: readonly HeroCollection[];
  /** The hero heading's id: the tab list's name. */
  labelledBy: string;
  /** "Shop the collection": each panel's link. */
  shopLabel: string;
  /** The first picture is preloaded when the hero opens the page. */
  priority?: boolean;
  /** next/link's `prefetch`; the design system passes `false`. */
  prefetch?: boolean | null;
};

const tabColumns = new Map<number, string>([
  [2, "sm:grid-cols-2"],
  [3, "sm:grid-cols-2 lg:grid-cols-3"],
  [4, "sm:grid-cols-2 lg:grid-cols-4"],
]);

function HeroCollectionTabs({
  collections,
  labelledBy,
  shopLabel,
  priority,
  prefetch,
}: HeroCollectionTabsProps) {
  const columns = tabColumns.get(collections.length) ?? "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <Tabs data-slot="hero-collection-tabs" defaultValue={0} className="gap-4 lg:gap-5">
      <TabsList
        aria-labelledby={labelledBy}
        activateOnFocus
        className={cn(
          "grid h-auto w-full grid-cols-1 items-stretch justify-start gap-3 rounded-none bg-transparent p-0",
          columns,
        )}
      >
        {collections.map((collection, index) => (
          <TabsTrigger
            key={collection.href}
            value={index}
            data-slot="hero-collection-tab"
            className="min-h-11 w-full min-w-0 flex-none items-center justify-start gap-3 rounded-lg border-0 bg-card p-2.5 text-start text-sm font-medium text-foreground ring-1 ring-border transition-colors after:hidden hover:bg-muted/30 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-active:ring-2 data-active:ring-primary group-data-[variant=default]/tabs-list:data-active:bg-muted/40 group-data-[variant=default]/tabs-list:data-active:shadow-none lg:p-3"
          >
            <Image
              src={collection.image.src}
              alt=""
              ratio="square"
              radius="md"
              sizes="56px"
              className="size-14 shrink-0 ring-1 ring-foreground/10"
            />
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-start">
              {/* CSS attr() draws 01/02/03 visually without polluting the tab's accessible name. */}
              <span
                aria-hidden="true"
                data-index={String(index + 1).padStart(2, "0")}
                className="font-mono text-[0.6875rem] leading-none font-medium text-muted-foreground tabular-nums before:content-[attr(data-index)]"
              />
              <span className="w-full leading-snug wrap-anywhere">{collection.title}</span>
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
      {collections.map((collection, index) => (
        <TabsContent
          key={collection.href}
          value={index}
          data-slot="hero-collection-panel"
          className="flex flex-col items-start gap-4"
        >
          <CollectionPanel
            collection={collection}
            shopLabel={shopLabel}
            priority={priority === true && index === 0}
            prefetch={prefetch}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}
HeroCollectionTabs.displayName = "shopblok:hero-collection-tabs";

export default HeroCollectionTabs;
export { HeroCollectionTabs };
export type { HeroCollectionTabsProps };
