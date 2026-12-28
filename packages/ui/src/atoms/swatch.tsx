// Ours, on the tokens (T23, T32; shadcn/ui base-nova). One colour or one image of a product's colour
// option in `sm` (18 px), `default` (28 px), or `lg` (32 px) visual sizes, each with an invisible
// `::after` 44 × 44 px hit area (padding-box math: 1 px border subtracts 2 px). `selected` adds
// `ring-2 ring-ring ring-offset-2` and `aria-pressed`; given a `role` (VariantSelector renders it as
// a radio through Base UI's `render` prop) it drops `aria-pressed`, which only a button may carry
// (axe `aria-allowed-attr`), and the role's own state (`aria-checked`) comes from the caller.
// `unavailable` strikes the disc through and adds `unavailableLabel` to its name, and the swatch
// stays reachable so a reader can still pick it and be told it is sold out; `disabled` cannot be
// used at all. The colour is data from the catalog (`colour`, any CSS colour), so it is not a
// token.
import Image from "next/image";
import type * as React from "react";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";

const swatchSizes = {
  sm: {
    button: "size-4.5 after:-inset-[14px]",
    imageSizes: "18px",
  },
  default: {
    button: "size-7 after:-inset-[9px]",
    imageSizes: "28px",
  },
  lg: {
    button: "size-8 after:-inset-[7px]",
    imageSizes: "32px",
  },
} as const;

type SwatchProps = Omit<
  React.ComponentProps<"button">,
  "children" | "aria-label" | "aria-pressed"
> & {
  /** The option's name ("Forest green"): the button's accessible name. */
  label: string;
  /** A CSS colour, from the catalog's option value. Give this or `image`. */
  colour?: string;
  /** The URL of a texture or product image, when a colour is not enough. */
  image?: string;
  /** Visual disc size: `sm` (18 px), `default` (28 px), or `lg` (32 px). */
  size?: keyof typeof swatchSizes;
  selected?: boolean;
} & (
    | { unavailable?: false; unavailableLabel?: string }
    | {
        /** Sold out in this option: struck through, still reachable. */
        unavailable: true;
        /** Read out after the name ("Unavailable"): without it the state would be a line alone. */
        unavailableLabel: string;
      }
  );

function Swatch({
  label,
  colour,
  image,
  size = "default",
  selected = false,
  unavailable = false,
  unavailableLabel,
  className,
  type = "button",
  role,
  ...props
}: SwatchProps) {
  const sized = swatchSizes[size];
  return (
    <button
      type={type}
      role={role}
      data-slot="swatch"
      data-size={size}
      data-selected={selected ? "" : undefined}
      data-unavailable={unavailable ? "" : undefined}
      aria-pressed={role === undefined || role === "button" ? selected : undefined}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full border border-border/70 outline-none transition-all after:absolute after:content-[''] hover:border-ring/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 data-selected:border-border/70 data-selected:ring-2 data-selected:ring-ring data-selected:ring-offset-2 data-selected:ring-offset-background data-checked:border-border/70 data-checked:ring-2 data-checked:ring-ring data-checked:ring-offset-2 data-checked:ring-offset-background data-unavailable:opacity-60",
        sized.button,
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="relative size-full overflow-hidden rounded-full"
        style={colour ? { backgroundColor: colour } : undefined}
      >
        {image ? (
          <Image src={image} alt="" fill sizes={sized.imageSizes} className="object-cover" />
        ) : null}
        {unavailable ? (
          <span className="absolute inset-x-0 top-1/2 h-0.5 -rotate-45 bg-foreground/70 shadow-[0_0_0_1px_var(--background)]" />
        ) : null}
      </span>
      <VisuallyHidden>
        {label}
        {unavailable && unavailableLabel ? `, ${unavailableLabel}` : null}
      </VisuallyHidden>
    </button>
  );
}

export { Swatch };
export type { SwatchProps };
