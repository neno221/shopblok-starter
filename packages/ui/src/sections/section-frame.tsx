// Ours (T63, SETUP.md "Blocks (T63)"; D79, SPEC §7.4). What every section sits in: a `<section>`
// (or a `<div>`, for the spacer) that applies the block's `sectionSettings`: the anchor as its `id`,
// the space above and below, the surface, the width of its content and where it shows. A section is
// not named after its heading: a page may hold two FAQs with the same heading, and two regions of
// one name are an axe violation (`landmark-unique`); the `<h2>` is what a screen reader jumps by.
//
// The `inverse` surface is the theme turned over rather than a colour of its own: it sets the
// tokens the components read (`--background`, `--primary`…) to the theme's dark and light ends
// inside the section, so a button, a link or a muted line inside it keeps its contrast without
// knowing where it is. The prices too (T64): the sale red has no shade that keeps 4.5:1 on the dark
// end, so a sale price there is the foreground, and the sale is said by the struck-through price,
// the badge and the price's hidden "Sale price". A server component.
import type { SectionSettings } from "@shopblok/registry/contracts";
import type * as React from "react";
import { cn } from "@shopblok/ui/lib/utils";

const spacings = {
  none: "py-0",
  small: "py-6 md:py-8",
  medium: "py-10 md:py-14",
  large: "py-16 md:py-24",
} as const;

const containers = {
  narrow: "max-w-3xl",
  default: "max-w-7xl",
  wide: "max-w-screen-2xl",
  full: "max-w-none",
} as const;

/** The theme turned over: the light end of the neutral scale on its dark end. */
const inverse =
  "[--background:var(--neutral-950)] [--foreground:var(--neutral-50)] [--card:var(--neutral-900)] [--card-foreground:var(--neutral-50)] [--muted:var(--neutral-900)] [--muted-foreground:var(--neutral-450)] [--primary:var(--neutral-50)] [--primary-foreground:var(--neutral-950)] [--secondary:var(--neutral-900)] [--secondary-foreground:var(--neutral-50)] [--accent:var(--neutral-900)] [--accent-foreground:var(--neutral-50)] [--border:var(--neutral-600)] [--input:var(--neutral-450)] [--ring:var(--neutral-450)] [--destructive:var(--red-400)] [--destructive-foreground:var(--neutral-950)] [--price:var(--neutral-50)] [--price-sale:var(--neutral-50)] [--price-original:var(--neutral-450)] [--rating:var(--amber-400)] [--success:var(--emerald-400)] [--success-foreground:var(--neutral-950)] [--warning:var(--yellow-400)] [--warning-foreground:var(--neutral-950)] [--info:var(--violet-400)] [--info-foreground:var(--neutral-950)] [--badge-sale:var(--red-400)] [--badge-sale-foreground:var(--neutral-950)] [--badge-new:var(--blue-400)] [--badge-new-foreground:var(--neutral-950)] [--stock-in:var(--emerald-400)] [--stock-low:var(--yellow-400)] [--stock-out:var(--red-400)]";

const surfaces = {
  default: "bg-background text-foreground",
  muted: "bg-muted text-foreground",
  inverse: cn(inverse, "bg-background text-foreground"),
} as const;

const visibilities = {
  all: "",
  // Shown below the `lg` breakpoint only, or from it only (the header's and the shell's line).
  mobile: "lg:hidden",
  desktop: "max-lg:hidden",
} as const;

/** The classes of a section's outer element and of its content's, for `settings`. */
function sectionFrameClasses(settings: SectionSettings = {}) {
  const {
    spacing = "medium",
    surface = "default",
    container = "default",
    visibility = "all",
  } = settings;
  return {
    outer: cn(
      "w-full min-w-0 scroll-mt-[calc(var(--header-offset,0px)+1rem)]",
      spacings[spacing],
      surfaces[surface],
      visibilities[visibility],
    ),
    inner: cn("mx-auto w-full min-w-0 px-4 md:px-6 lg:px-8", containers[container]),
  };
}

type SectionFrameProps = Omit<React.HTMLAttributes<HTMLElement>, "id"> & {
  settings?: SectionSettings;
  /** The section's `data-slot` (`faq-section`). */
  slot: string;
  /** `div` for a section that is not a part of the page's outline (the spacer). */
  as?: "section" | "div";
  /** The content's own classes (its grid, its alignment). */
  innerClassName?: string;
  /**
   * The section has a picture behind its words, so the transparent header may lie over it when it
   * opens the page (D103, T80). It says so as `data-under-header` with the widths it is shown at
   * (`all`, `mobile` or `desktop`, its `visibility`), so the shell's rule in `globals.css` reads it
   * only where the section is drawn: a hero hidden on a phone leaves the header solid there.
   */
  underHeader?: boolean;
};

function SectionFrame({
  settings,
  slot,
  as: Root = "section",
  className,
  innerClassName,
  underHeader = false,
  children,
  ...props
}: SectionFrameProps) {
  const classes = sectionFrameClasses(settings);
  return (
    <Root
      id={settings?.anchor}
      data-slot={slot}
      data-surface={settings?.surface ?? "default"}
      data-under-header={underHeader ? (settings?.visibility ?? "all") : undefined}
      className={cn(classes.outer, className)}
      {...props}
    >
      <div className={cn(classes.inner, innerClassName)}>{children}</div>
    </Root>
  );
}

type SectionHeadingProps = React.ComponentProps<"h2"> & {
  /** 1 for a full-bleed band that opens the page and takes its `<h1>` (T82); 2 by default. */
  level?: 1 | 2;
};

/** A section's heading: an `<h2>`, since a page's `<h1>` is its title. */
function SectionHeading({ className, level = 2, ...props }: SectionHeadingProps) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <Heading
      data-slot="section-heading"
      className={cn("text-2xl font-semibold text-balance wrap-anywhere md:text-3xl", className)}
      {...props}
    />
  );
}

export { SectionFrame, SectionHeading, sectionFrameClasses };
export type { SectionFrameProps, SectionHeadingProps };
