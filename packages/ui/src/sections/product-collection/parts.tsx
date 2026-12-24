// Ours (T81, SETUP.md "Catalog block variants (T81)"; D99). What the product collection's members
// share: the heading and its line, the empty state (the editor's `message`) and the link to the
// listing the products come from. They moved here from `standard.tsx` with their classes
// unchanged, so the first member's pixels are M4's.
import type { SectionLink } from "@shopblok/registry/contracts";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Link, linkRel, NewTabNote } from "@shopblok/ui/atoms/link";
import { cn } from "@shopblok/ui/lib/utils";
import { EmptyState } from "@shopblok/ui/molecules/empty-state";
import { SectionFrame, SectionHeading } from "@shopblok/ui/sections/section-frame";
import { ArrowRightIcon, PackageOpenIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import type { ProductCollectionSectionProps } from "./standard";

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

/** The heading and the line under it. */
function ProductCollectionIntro({
  heading,
  intro,
  headingId,
  className,
}: {
  heading: string;
  intro?: string;
  /** The heading's id, for a tab list or a list it names. */
  headingId?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <SectionHeading id={headingId} className="tracking-tight">
        {heading}
      </SectionHeading>
      {intro === undefined ? null : (
        <p className="max-w-prose text-sm text-pretty wrap-anywhere text-muted-foreground md:text-base">
          {intro}
        </p>
      )}
    </div>
  );
}

/** The heading/intro row with the optional right-aligned browse action link. */
function ProductCollectionHeader({
  heading,
  intro,
  headingId,
  link,
  copy,
  prefetch,
  className,
}: {
  heading: string;
  intro?: string;
  headingId?: string;
  link?: SectionLink;
  copy: ProductCollectionSectionProps["copy"];
  prefetch?: boolean | null;
  className?: string;
}) {
  return (
    <div
      data-slot="product-collection-header"
      className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}
    >
      <ProductCollectionIntro
        heading={heading}
        intro={intro}
        headingId={headingId}
        className="flex-1 basis-64"
      />
      <ProductCollectionLink link={link} copy={copy} prefetch={prefetch} className="shrink-0" />
    </div>
  );
}

/** What the section says when its source has no product and the editor asked to say so. */
function ProductCollectionEmpty({
  empty,
  prefetch,
}: Pick<ProductCollectionSectionProps, "empty" | "prefetch">) {
  return empty === undefined ? null : (
    <EmptyState {...empty} icon={PackageOpenIcon} headingLevel={3} prefetch={prefetch} />
  );
}

/**
 * A member's section when its source has no product: the heading over the empty state, as the
 * first member draws it, with the member's own `data-variant` (the shop leaves the block out
 * instead when the editor chose to hide it).
 */
function EmptyCollection({
  variant,
  settings,
  heading,
  intro,
  empty,
  prefetch,
  className,
}: ProductCollectionSectionProps & { variant: string }) {
  return (
    <SectionFrame
      data-variant={variant}
      settings={settings}
      slot="product-collection-section"
      className={className}
      innerClassName="flex flex-col gap-6 md:gap-8"
    >
      <ProductCollectionIntro heading={heading} intro={intro} />
      <ProductCollectionEmpty empty={empty} prefetch={prefetch} />
    </SectionFrame>
  );
}

/** The link to the listing the products come from, styled as a crisp Nova action with arrow cue. */
function ProductCollectionLink({
  link,
  copy,
  prefetch,
  className,
}: Pick<ProductCollectionSectionProps, "link" | "copy" | "prefetch"> & { className?: string }) {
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

export {
  EmptyCollection,
  ProductCollectionEmpty,
  ProductCollectionHeader,
  ProductCollectionIntro,
  ProductCollectionLink,
};
