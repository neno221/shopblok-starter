// Ours (T81, SETUP.md "Catalog block variants (T81)"; M5 plan §1a, D100). The category showcase's
// `banner` member: wide tiles, one across on a phone and two from `md`, the category's name large on
// its picture over the `overlay` scrim (D100's rule for text on a picture: light text keeps 5.7:1 on
// a white photo). An odd last tile takes the whole row. Each tile is one link named by its
// category; the picture is decoration. A server component.
import { Badge } from "@shopblok/ui/atoms/badge";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import { ArrowRightIcon } from "lucide-react";
import NextLink from "next/link";
import { overlayTokens } from "../overlay-tokens";
import { CategoryShowcaseHeader, type LinkHref } from "./parts";
import type { CategoryShowcaseSectionProps } from "./standard";

function CategoryShowcaseBanner({
  settings,
  heading,
  intro,
  link,
  tiles,
  copy,
  prefetch,
  className,
}: CategoryShowcaseSectionProps) {
  return (
    <SectionFrame
      data-variant="banner"
      settings={settings}
      slot="category-showcase-section"
      className={className}
      innerClassName="flex flex-col gap-6 lg:gap-8"
    >
      <CategoryShowcaseHeader
        heading={heading}
        intro={intro}
        link={link}
        copy={copy}
        prefetch={prefetch}
      />
      <ul data-slot="category-banners" className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        {tiles.map((tile, index) => {
          const wide = index === tiles.length - 1 && index % 2 === 0;
          return (
            <li key={tile.href} className={cn("min-w-0", wide && "md:col-span-2")}>
              <NextLink
                href={tile.href as LinkHref}
                prefetch={prefetch}
                data-slot="category-tile"
                className="group relative isolate flex aspect-[16/9] min-h-64 w-full min-w-0 flex-col justify-end overflow-hidden rounded-xl bg-muted p-4 ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:p-6"
              >
                {tile.image === undefined ? null : (
                  <Image
                    src={tile.image.src}
                    alt={tile.image.alt}
                    radius="none"
                    sizes={wide ? "100vw" : "(min-width: 768px) 50vw, 100vw"}
                    className="absolute inset-0 -z-10 aspect-auto h-full"
                    imageClassName="transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                )}
                <Badge
                  variant="outline"
                  size="xl"
                  className={cn(
                    "min-h-11 max-w-full justify-start gap-2 self-start rounded-lg border-overlay-foreground/25 bg-overlay px-4 py-2 text-start text-lg font-semibold tracking-tight text-balance wrap-anywhere backdrop-blur-sm underline-offset-4 group-hover:underline md:text-xl",
                    overlayTokens,
                  )}
                >
                  <span className="min-w-0">{tile.label}</span>
                  <ArrowRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                  />
                </Badge>
              </NextLink>
            </li>
          );
        })}
      </ul>
    </SectionFrame>
  );
}

export { CategoryShowcaseBanner };
