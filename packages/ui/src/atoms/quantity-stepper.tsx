// Vendored from ReUI (`@reui/number-field`, shadcn CLI 4.21.4, style base-vega), 2026-10-16. MIT,
// see packages/ui/NOTICE.md. Edited (ReUI Nova overhaul): compact ButtonGroup-style stepper with
// `default` (`h-8`) and `sm` (`h-7`) heights, logical `border-e`/`border-s` dividers,
// `rounded-lg`, `ring-ring/50`, `aria-invalid` ring, and outer non-overlapping `::after` 44 × 44 px
// hit areas (no overlap with the center input); accessible labels required; Lucide icons; light only.
"use client";

import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import { MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "@shopblok/ui/lib/utils";

type QuantityStepperProps = Omit<NumberFieldPrimitive.Root.Props, "children" | "render"> & {
  /** The input's accessible name ("Quantity"). */
  label: string;
  /** The minus button's accessible name ("Decrease quantity"). */
  decrementLabel: string;
  /** The plus button's accessible name ("Increase quantity"). */
  incrementLabel: string;
  /** Visual height: `default` (32 px) or `sm` (28 px). */
  size?: "sm" | "default";
};

const stepButton =
  "relative flex h-full shrink-0 cursor-pointer items-center justify-center outline-none transition-colors after:absolute after:content-[''] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0";

function QuantityStepper({
  className,
  label,
  decrementLabel,
  incrementLabel,
  size = "default",
  min = 1,
  step = 1,
  ...props
}: QuantityStepperProps) {
  const isSmall = size === "sm";
  return (
    <NumberFieldPrimitive.Root
      data-slot="quantity-stepper"
      data-size={size}
      min={min}
      step={step}
      className={cn("flex w-fit max-w-full", className)}
      {...props}
    >
      <NumberFieldPrimitive.Group
        data-slot="quantity-stepper-group"
        className={cn(
          "relative flex w-fit max-w-full items-center justify-between rounded-lg border border-border bg-background transition-colors has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50",
          isSmall ? "h-7" : "h-8",
        )}
      >
        <NumberFieldPrimitive.Decrement
          data-slot="quantity-stepper-decrement"
          aria-label={decrementLabel}
          className={cn(
            stepButton,
            "rounded-s-lg border-e border-border",
            // Padding box inside bordered group: default is 31 × 30 px (+13 start, +7 y = 44 × 44);
            // sm is 27 × 26 px (+17 start, +9 y = 44 × 44). Extends outward only to avoid the input.
            isSmall
              ? "w-7 after:-inset-y-[9px] after:-start-[17px] after:end-0 [&_svg]:size-3.5"
              : "w-8 after:-inset-y-[7px] after:-start-[13px] after:end-0 [&_svg]:size-4",
          )}
        >
          <MinusIcon aria-hidden="true" />
        </NumberFieldPrimitive.Decrement>
        <NumberFieldPrimitive.Input
          data-slot="quantity-stepper-input"
          aria-label={label}
          className="h-full w-10 min-w-0 flex-1 bg-transparent px-1 text-center text-base font-medium tabular-nums outline-none md:text-sm"
        />
        <NumberFieldPrimitive.Increment
          data-slot="quantity-stepper-increment"
          aria-label={incrementLabel}
          className={cn(
            stepButton,
            "rounded-e-lg border-s border-border",
            isSmall
              ? "w-7 after:-inset-y-[9px] after:start-0 after:-end-[17px] [&_svg]:size-3.5"
              : "w-8 after:-inset-y-[7px] after:start-0 after:-end-[13px] [&_svg]:size-4",
          )}
        >
          <PlusIcon aria-hidden="true" />
        </NumberFieldPrimitive.Increment>
      </NumberFieldPrimitive.Group>
    </NumberFieldPrimitive.Root>
  );
}

export { QuantityStepper };
export type { QuantityStepperProps };
