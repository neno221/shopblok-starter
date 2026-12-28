// Ours, on the tokens (T23, T32; shadcn/ui base-nova). One size option ("M", "42", "One size") as a
// rectangular tile (`min-h-9 min-w-12`, `rounded-lg`) with an invisible `::after` 44 px vertical
// hit area (padding-box math: 34 px + 2 × 5 px = 44 px). `selected` is a solid primary fill and
// `aria-pressed`; given a `role` (VariantSelector renders it as a radio through Base UI's `render`
// prop) it drops `aria-pressed`, which only a button may carry (axe `aria-allowed-attr`), and the
// role's own state (`aria-checked` / `data-checked`) comes from the caller. `unavailable` strikes
// the text through and adds `unavailableLabel` to the name, and stays reachable; `disabled` cannot
// be used. Long labels wrap. Selected and sold out keeps the fill's own foreground (contrast).
import type * as React from "react";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";

type SizePillProps = Omit<React.ComponentProps<"button">, "aria-pressed"> & {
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

function SizePill({
  selected = false,
  unavailable = false,
  unavailableLabel,
  className,
  children,
  type = "button",
  role,
  ...props
}: SizePillProps) {
  return (
    <button
      type={type}
      role={role}
      data-slot="size-pill"
      data-selected={selected ? "" : undefined}
      data-unavailable={unavailable ? "" : undefined}
      aria-pressed={role === undefined || role === "button" ? selected : undefined}
      className={cn(
        "relative inline-flex min-h-9 min-w-12 items-center justify-center rounded-lg border border-border bg-background px-3 py-1.5 text-center text-sm leading-snug font-medium transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-[''] hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-selected:border-primary data-selected:bg-primary data-selected:text-primary-foreground data-selected:hover:bg-primary/90 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-checked:hover:bg-primary/90 data-unavailable:not-data-selected:border-dashed data-unavailable:not-data-selected:border-input data-unavailable:not-data-selected:text-muted-foreground data-unavailable:line-through",
        className,
      )}
      {...props}
    >
      {children}
      {unavailable && unavailableLabel ? (
        <VisuallyHidden>, {unavailableLabel}</VisuallyHidden>
      ) : null}
    </button>
  );
}

export { SizePill };
export type { SizePillProps };
