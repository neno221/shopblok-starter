// Vendored from shadcn/ui (`shadcn add pagination`, CLI 4.21.4, style base-vega), 2026-10-17. MIT,
// see packages/ui/NOTICE.md. Edited for shadcn/ui base-nova (and SETUP.md "Primitives (T31)"): every string a
// reader sees or hears is a required `label` prop in the page's language; `PaginationLink` is a
// plain `<a>` with `buttonVariants`; visual sizing follows Nova (`min-h-8 min-w-8 rounded-lg`,
// `size-8` ellipsis, `gap-3.5` content) with a 44 px hit area on each link
// (`after:-inset-x-[7px] after:-inset-y-[7px]`: 30 px padding box + 14 px = 44 px, leaving 2 px
// clearance within the 14 px gap on both axes, D32); the current page is the filled `default` variant; padding
// is logical (`ps-2!`, `pe-2!`), and the chevrons turn with `rtl:rotate-180`. No "use client".
import type * as React from "react";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@shopblok/ui/lib/utils";

import { buttonVariants } from "@shopblok/ui/atoms/button";
import { ChevronLeftIcon, ChevronRightIcon, MoreHorizontalIcon } from "lucide-react";

type PaginationProps = Omit<React.ComponentProps<"nav">, "aria-label" | "aria-labelledby"> & {
  /** The navigation's accessible name ("Pagination", in the page's language). */
  label: string;
};

function Pagination({ className, label, ...props }: PaginationProps) {
  return (
    <nav
      role="navigation"
      aria-label={label}
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  );
}

function PaginationContent({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex items-center gap-3.5", className)}
      {...props}
    />
  );
}

function PaginationItem({ ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

type PaginationLinkProps = {
  isActive?: boolean;
} & Pick<VariantProps<typeof buttonVariants>, "size"> &
  React.ComponentProps<"a">;

function PaginationLink({
  className,
  isActive,
  size = "icon",
  children,
  ...props
}: PaginationLinkProps) {
  const isIcon = size === "icon";
  return (
    <a
      aria-current={isActive ? "page" : undefined}
      data-slot="pagination-link"
      data-active={isActive}
      className={cn(
        buttonVariants({ variant: isActive ? "default" : "ghost", size: isIcon ? "default" : size }),
        "relative min-h-8 min-w-8 rounded-lg after:absolute after:-inset-x-[7px] after:-inset-y-[7px] after:content-['']",
        isIcon && "gap-0 px-0",
        className,
      )}
      {...props}
    >
      {children}
    </a>
  );
}

type PaginationStepProps = Omit<
  React.ComponentProps<typeof PaginationLink>,
  "children" | "size" | "aria-label"
> & {
  /** The link's text and accessible name ("Previous" or "Next", in the page's language). */
  label: string;
};

function PaginationPrevious({ className, label, ...props }: PaginationStepProps) {
  return (
    <PaginationLink size="default" className={cn("min-w-11 ps-2!", className)} {...props}>
      <ChevronLeftIcon data-icon="inline-start" aria-hidden="true" className="rtl:rotate-180" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </PaginationLink>
  );
}

function PaginationNext({ className, label, ...props }: PaginationStepProps) {
  return (
    <PaginationLink size="default" className={cn("min-w-11 pe-2!", className)} {...props}>
      <span className="sr-only sm:not-sr-only">{label}</span>
      <ChevronRightIcon data-icon="inline-end" aria-hidden="true" className="rtl:rotate-180" />
    </PaginationLink>
  );
}

function PaginationEllipsis({
  className,
  label,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & {
  /** What the gap stands for, read out in its place ("More pages", in the page's language). */
  label: string;
}) {
  return (
    <span
      data-slot="pagination-ellipsis"
      className={cn(
        "flex size-8 items-center justify-center [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <MoreHorizontalIcon aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
export type { PaginationProps, PaginationLinkProps };
