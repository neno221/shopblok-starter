// Ours, on the tokens (T23, T33; shadcn/ui base-nova). A compact pill chip (`min-h-7`, `text-xs`,
// `font-medium`) with optional active `selected` state and optional remove control (`onRemove` or
// `removeHref`). When removable, the remove control (`size-6`, borderless) carries an invisible
// `::after` 44 × 44 px hit area (`after:-inset-[10px]`); otherwise the chip itself expands
// vertically to 44 px (`after:-inset-y-[9px]`, padding-box math: 26 px + 2 × 9 px = 44 px).
import NextLink from "next/link";
import { XIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@shopblok/ui/lib/utils";

type ChipProps = Omit<React.ComponentProps<"span">, "children"> & {
  children: React.ReactNode;
  variant?: "secondary" | "outline";
  /** Marks the chip active/selected with primary fill. */
  selected?: boolean;
} & (
    | {
        onRemove?: undefined;
        removeHref?: undefined;
        removeLabel?: undefined;
        prefetch?: undefined;
      }
    | {
        /** Shows the remove button. */
        onRemove: () => void;
        removeHref?: undefined;
        /** The remove button's accessible name ("Remove", in the page's language). */
        removeLabel: string;
        prefetch?: undefined;
      }
    | {
        onRemove?: undefined;
        /** Shows the remove link, to this path or URL (the page without what the chip stands for). */
        removeHref: string;
        /** The remove link's accessible name ("Remove Color: Black", in the page's language). */
        removeLabel: string;
        /** The link's `prefetch` (next/link): unset, Next decides; `false` for a link that need not be ready. */
        prefetch?: boolean | null;
      }
  );

// `next/link` takes whatever an app with typed routes narrows its `href` to; the chip's is a string
// the app built (the same cast as ProductCard's title link).
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

const removeClasses =
  "relative flex size-6 shrink-0 items-center justify-center rounded-full outline-none transition-colors after:absolute after:-inset-[10px] after:content-[''] hover:bg-muted group-data-selected/chip:hover:bg-primary-foreground/15 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5";

function Chip({
  className,
  variant = "secondary",
  selected = false,
  onRemove,
  removeHref,
  removeLabel,
  prefetch,
  children,
  ...props
}: ChipProps) {
  const removable = onRemove !== undefined || removeHref !== undefined;
  return (
    <span
      data-slot="chip"
      data-selected={selected ? "" : undefined}
      className={cn(
        "group/chip relative inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full border border-transparent ps-3 text-xs leading-snug font-medium transition-colors",
        !removable && "after:absolute after:inset-x-0 after:-inset-y-[9px] after:content-['']",
        removable ? "pe-0.5" : "pe-3",
        selected
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
          : variant === "outline"
            ? "border-border bg-transparent text-foreground hover:bg-muted"
            : "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
        className,
      )}
      {...props}
    >
      <span className="min-w-0 py-1 wrap-anywhere">{children}</span>
      {removeHref !== undefined ? (
        <NextLink
          href={removeHref as LinkHref}
          prefetch={prefetch}
          data-slot="chip-remove"
          aria-label={removeLabel}
          className={removeClasses}
        >
          <XIcon aria-hidden="true" />
        </NextLink>
      ) : onRemove !== undefined ? (
        <button
          type="button"
          data-slot="chip-remove"
          aria-label={removeLabel}
          onClick={onRemove}
          className={removeClasses}
        >
          <XIcon aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}

export { Chip };
export type { ChipProps };
