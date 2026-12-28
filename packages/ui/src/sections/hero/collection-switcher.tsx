// Ours (T80, SETUP.md "Hero variants and the transparent header (T80)"; M5 plan §1a, D100, D102).
// The hero's `collection-switcher` member: the words, then two to four collections, each the
// editor's picture and the way into its listing. In the browser they are tabs (`collection-tabs.tsx`,
// loaded on demand by `collection-switcher-island.tsx`) that switch the picture and the link. Without
// scripts, before the tabs' code has loaded and for a crawler, it is a list of the collections'
// links over the first one's picture and link: the tabs, once drawn, hide that list through the
// `:has()` rule on the wrapper, so nothing is drawn twice. The tab list is named by the heading.
// The contract refuses it without collections; the source's products are not drawn. A server
// component.
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import NextLink from "next/link";
import { useId } from "react";
import type * as React from "react";
import { CollectionPanel } from "./collection-panel";
import { HeroCollectionSwitcherIsland } from "./collection-switcher-island";
import {
  HeroActions,
  HeroEyebrow,
  HeroHeading,
  HeroSubheading,
  type HeroSectionProps,
} from "./parts";

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

const listColumns = new Map<number, string>([
  [2, "sm:grid-cols-2"],
  [3, "sm:grid-cols-2 lg:grid-cols-3"],
  [4, "sm:grid-cols-2 lg:grid-cols-4"],
]);

function HeroCollectionSwitcher({
  settings,
  eyebrow,
  heading,
  subheading,
  collections = [],
  links,
  countdown,
  copy,
  locale,
  headingLevel = 2,
  timeZone,
  frozen,
  prefetch,
  className,
}: HeroSectionProps) {
  const headingId = useId();
  const [first] = collections;
  const columns = listColumns.get(collections.length) ?? "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <SectionFrame
      data-variant="collection-switcher"
      settings={settings}
      slot="hero-section"
      className={className}
      innerClassName="flex flex-col gap-8 lg:gap-10"
    >
      <div className="flex min-w-0 flex-col items-start gap-4 md:gap-5">
        <HeroEyebrow>{eyebrow}</HeroEyebrow>
        <HeroHeading id={headingId} level={headingLevel}>
          {heading}
        </HeroHeading>
        <HeroSubheading>{subheading}</HeroSubheading>
        <HeroActions
          countdown={countdown}
          links={links}
          copy={copy}
          locale={locale}
          timeZone={timeZone}
          frozen={frozen}
          prefetch={prefetch}
          className="pt-1"
        />
      </div>
      {first === undefined ? null : (
        <div
          data-slot="hero-collections"
          className="group/collections flex min-w-0 flex-col gap-4 lg:gap-5"
        >
          <HeroCollectionSwitcherIsland
            collections={collections}
            labelledBy={headingId}
            shopLabel={copy.collectionSpotlight.shop}
            priority={headingLevel === 1}
            prefetch={prefetch}
          />
          <div
            data-slot="hero-collection-list"
            className="flex flex-col items-start gap-4 group-has-data-[slot=hero-collection-tabs]/collections:hidden lg:gap-5"
          >
            <ul aria-labelledby={headingId} className={cn("grid w-full grid-cols-1 gap-3", columns)}>
              {collections.map((collection, index) => (
                <li key={collection.href} className="max-w-full min-w-0">
                  <NextLink
                    href={collection.href as LinkHref}
                    prefetch={prefetch}
                    className={cn(
                      "flex min-h-11 w-full min-w-0 items-center justify-start gap-3 rounded-lg p-2.5 text-start text-sm font-medium text-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:p-3",
                      index === 0
                        ? "bg-muted/40 ring-2 ring-primary"
                        : "bg-card ring-1 ring-border hover:bg-muted/30",
                    )}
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
                      {/* CSS attr() draws 01/02/03 visually without altering the link's textContent. */}
                      <span
                        aria-hidden="true"
                        data-index={String(index + 1).padStart(2, "0")}
                        className="font-mono text-[0.6875rem] leading-none font-medium text-muted-foreground tabular-nums before:content-[attr(data-index)]"
                      />
                      <span className="w-full leading-snug wrap-anywhere">{collection.title}</span>
                    </span>
                  </NextLink>
                </li>
              ))}
            </ul>
            <CollectionPanel
              collection={first}
              shopLabel={copy.collectionSpotlight.shop}
              priority={headingLevel === 1}
              prefetch={prefetch}
            />
          </div>
        </div>
      )}
    </SectionFrame>
  );
}

export { HeroCollectionSwitcher };
