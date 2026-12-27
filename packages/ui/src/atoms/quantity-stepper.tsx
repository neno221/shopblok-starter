// Ours, on Base UI NumberField and Lucide icons (shadcn/ui base-nova styling).
// Compact stepper framed with `ring-1 ring-border` so the input keeps its 32 px height,
// `default` (`w-8`) and `sm` (`w-7`) button widths, logical `border-e`/`border-s` dividers,
// and outward non-overlapping `::after` 44 × 44 px hit areas. Requires accessible labels
// for the input and both step buttons; light only.
// A client component because it wraps Base UI's interactive `NumberField`.
"use client";

import { NumberField } from "@base-ui/react/number-field";
import { MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "@shopblok/ui/lib/utils";

type QuantityStepperProps = Omit<NumberField.Root.Props, "children" | "render"> & {
  /** The input's accessible name ("Quantity"). */
  label: string;
  /** The minus button's accessible name ("Decrease quantity"). */
  decrementLabel: string;
  /** The plus button's accessible name ("Increase quantity"). */
  incrementLabel: string;
  /** Button width density (`default` 32 px or `sm` 28 px); input height stays 32 px. */
  size?: "sm" | "default";
};

const stepButtonClasses =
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
    <NumberField.Root
      data-slot="quantity-stepper"
      data-size={size}
      min={min}
      step={step}
      className={cn("flex w-fit max-w-full", className)}
      {...props}
    >
      <NumberField.Group
        data-slot="quantity-stepper-group"
        className="relative flex h-8 w-fit max-w-full items-center justify-between rounded-lg bg-background ring-1 ring-border transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50"
      >
        <NumberField.Decrement
          data-slot="quantity-stepper-decrement"
          aria-label={decrementLabel}
          className={cn(
            stepButtonClasses,
            "rounded-s-lg border-e border-border",
            // Padding box inside ring-framed h-8 group: default is 31 × 32 px (+13 start, +6 y = 44 × 44);
            // sm is 27 × 32 px (+17 start, +6 y = 44 × 44). Extends outward only to avoid the input.
            isSmall
              ? "w-7 after:-inset-y-[6px] after:-start-[17px] after:end-0 [&_svg]:size-3.5"
              : "w-8 after:-inset-y-[6px] after:-start-[13px] after:end-0 [&_svg]:size-4",
          )}
        >
          <MinusIcon aria-hidden="true" />
        </NumberField.Decrement>
        <NumberField.Input
          data-slot="quantity-stepper-input"
          aria-label={label}
          className="h-full w-10 min-w-0 flex-1 bg-transparent px-1 text-center text-base font-medium tabular-nums outline-none md:text-sm"
        />
        <NumberField.Increment
          data-slot="quantity-stepper-increment"
          aria-label={incrementLabel}
          className={cn(
            stepButtonClasses,
            "rounded-e-lg border-s border-border",
            isSmall
              ? "w-7 after:-inset-y-[6px] after:start-0 after:-end-[17px] [&_svg]:size-3.5"
              : "w-8 after:-inset-y-[6px] after:start-0 after:-end-[13px] [&_svg]:size-4",
          )}
        >
          <PlusIcon aria-hidden="true" />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}

export { QuantityStepper };
export type { QuantityStepperProps };
