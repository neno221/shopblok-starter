// Ours (T81, SETUP.md "Catalog block variants (T81)"; D99). What the category showcase's members
// share: the heading and the line over the tiles, and the editor's link under them, moved here from
// `standard.tsx` with their classes unchanged, so the first member's pixels are M4's. Server parts.
import type {
  CategoryShowcaseSection as CategoryShowcaseSectionData,
  SectionLink,
} from "@shopblok/registry/contracts";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Link, linkRel, NewTabNote } from "@shopblok/ui/atoms/link";
import { cn } from "@shopblok/ui/lib/utils";
import { SectionHeading } from "@shopblok/ui/sections/section-frame";
import { ArrowRightIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import type { CategoryShowcaseSectionProps } from "./standard";

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

type CategoryTileData = CategoryShowcaseSectionData["tiles"][number];

/** The heading and the line over the tiles; nothing when the editor wrote neither. */
function CategoryShowcaseIntro({
  heading,
  intro,
  headingId,
  className,
}: {
  heading?: string;
  intro?: string;
  /** The heading's id, for a list or a carousel it names. */
  headingId?: string;
  className?: string;
}) {
  if (heading === undefined && intro === undefined) return null;
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      {heading === undefined ? null : (
        <SectionHeading id={headingId} className="tracking-tight">
          {heading}
        </SectionHeading>
      )}
      {intro === undefined ? null : (
        <p className="max-w-prose text-sm text-pretty wrap-anywhere text-muted-foreground md:text-base">
          {intro}
        </p>
      )}
    </div>
  );
}

/** Heading/intro row with right-aligned browse action; nothing when none are set. */
function CategoryShowcaseHeader({
  heading,
  intro,
  headingId,
  link,
  copy,
  prefetch,
  className,
}: {
  heading?: string;
  intro?: string;
  headingId?: string;
  link?: SectionLink;
  copy: CategoryShowcaseSectionProps["copy"];
  prefetch?: boolean | null;
  className?: string;
}) {
  if (heading === undefined && intro === undefined && link === undefined) return null;
  return (
    <div
      data-slot="category-showcase-header"
      className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}
    >
      <CategoryShowcaseIntro
        heading={heading}
        intro={intro}
        headingId={headingId}
        className="flex-1 basis-64"
      />
      <CategoryShowcaseLink link={link} copy={copy} prefetch={prefetch} className="shrink-0" />
    </div>
  );
}

/** The editor's link to browse all categories, styled as a crisp Nova action with arrow cue. */
function CategoryShowcaseLink({
  link,
  copy,
  prefetch,
  className,
}: Pick<CategoryShowcaseSectionProps, "link" | "copy" | "prefetch"> & { className?: string }) {
  if (link === undefined) return null;
  const target = link.external === true ? "_blank" : undefined;
  const href = link.href as LinkHref;
  const arrow = (
    <ArrowRightIcon
      aria-hidden="true"
      className="size-3.5 shrink-0 transition-transform duration-200 group-hover/browse:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180 rtl:group-hover/browse:-translate-x-0.5"
    />
  );
  return (
    <div data-slot="section-links" className={cn("flex flex-wrap items-center gap-3", className)}>
      {link.appearance === "text" ? (
        <Link
          href={href}
          prefetch={prefetch}
          variant="standalone"
          newTabLabel={copy.newTab}
          className="group/browse inline-flex max-w-full items-center gap-1.5 text-sm font-medium wrap-anywhere"
          target={target}
        >
          {link.label}
          {arrow}
        </Link>
      ) : (
        <NextLink
          href={href}
          prefetch={prefetch}
          rel={linkRel(target, undefined)}
          className={cn(
            buttonVariants({
              variant: link.appearance === "outline" ? "outline" : "default",
              size: "sm",
            }),
            "group/browse max-w-full wrap-anywhere",
          )}
          target={target}
        >
          {link.label}
          {arrow}
          <NewTabNote target={target} label={copy.newTab} />
        </NextLink>
      )}
    </div>
  );
}

/** The list's or the carousel's name: the heading when there is one, else the catalog's words. */
function namedBy(headingId: string, heading: string | undefined, label: string) {
  return heading === undefined ? { "aria-label": label } : { "aria-labelledby": headingId };
}

export { CategoryShowcaseHeader, CategoryShowcaseIntro, CategoryShowcaseLink, namedBy };
export type { CategoryTileData, LinkHref };
