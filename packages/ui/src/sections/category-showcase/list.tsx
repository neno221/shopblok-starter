// Ours (T81, SETUP.md "Catalog block variants (T81)"; M5 plan §1a, D100). The category showcase's
// `list` member: an index of the shop. The categories' names in columns (one on a phone, two from
// `sm`, three from `md`, four from `lg`), each beside a small round picture, one link of at least
// 44 px per category, named by it; the pictures are decoration. A category's whole path is its
// name's place in the tree, so the columns read in the tree's order. A server component.
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import { ArrowRightIcon } from "lucide-react";
import NextLink from "next/link";
import { useId } from "react";
import { CategoryShowcaseHeader, namedBy, type LinkHref } from "./parts";
import type { CategoryShowcaseSectionProps } from "./standard";

function CategoryShowcaseList({
  settings,
  heading,
  intro,
  link,
  tiles,
  copy,
  prefetch,
  className,
}: CategoryShowcaseSectionProps) {
  const headingId = useId();
  return (
    <SectionFrame
      data-variant="list"
      settings={settings}
      slot="category-showcase-section"
      className={className}
      innerClassName="flex flex-col gap-6 lg:gap-8"
    >
      <CategoryShowcaseHeader
        heading={heading}
        intro={intro}
        headingId={headingId}
        link={link}
        copy={copy}
        prefetch={prefetch}
      />
      <ul
        data-slot="category-index"
        {...namedBy(headingId, heading, copy.categoryShowcase.label)}
        className="flex flex-col"
      >
        {tiles.map((tile) => (
          <li
            key={tile.href}
            className="min-w-0 border-b border-border py-6 first:pt-0 last:border-b-0 last:pb-0"
          >
            <NextLink
              href={tile.href as LinkHref}
              prefetch={prefetch}
              data-slot="category-tile"
              className="group flex flex-col gap-4 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-row sm:items-center sm:gap-6"
            >
              {tile.image === undefined ? (
                <span
                  aria-hidden="true"
                  className="aspect-[4/3] w-full shrink-0 rounded-md bg-muted sm:w-44 md:w-[13.5rem]"
                />
              ) : (
                <Image
                  src={tile.image.src}
                  alt={tile.image.alt}
                  ratio="landscape"
                  radius="md"
                  sizes="(min-width: 768px) 216px, (min-width: 640px) 176px, 100vw"
                  className="aspect-[4/3] w-full shrink-0 sm:w-44 md:w-[13.5rem]"
                  imageClassName="transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />
              )}
              <span className="min-w-0 flex-1 text-lg font-semibold tracking-tight text-foreground wrap-anywhere underline-offset-4 group-hover:underline">
                {tile.label}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  buttonVariants({ variant: "outline", size: "icon-sm" }),
                  "pointer-events-none shrink-0 self-start group-hover:bg-muted sm:self-center",
                )}
              >
                <ArrowRightIcon className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
              </span>
            </NextLink>
          </li>
        ))}
      </ul>
    </SectionFrame>
  );
}

export { CategoryShowcaseList };
