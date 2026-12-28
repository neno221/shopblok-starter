// Vendored from shadcn/ui (`shadcn add switch`, CLI 4.21.4, style base-vega), 2026-10-16. MIT, see
// packages/ui/NOTICE.md. Edited (shadcn/ui base-nova): `default` (32 × 18.4 px) and optional `sm`
// (24 × 14 px) tracks with exact invisible `::after` 44 × 44 px hit areas (padding-box math: 1 px
// border subtracts 2 px), flat (no `shadow-xs`), `focus-visible:ring-ring/50`, `aria-invalid` ring,
// RTL thumb motion, light only (no `dark:`). Put it in a `Label` for a bigger target and a name.
"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@shopblok/ui/lib/utils";

function Switch({
  className,
  size = "default",
  ...props
}: SwitchPrimitive.Root.Props & {
  size?: "default" | "sm";
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-all outline-none group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0 after:absolute after:content-[''] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-checked:bg-primary data-unchecked:bg-input data-disabled:cursor-not-allowed data-disabled:opacity-50",
        size === "sm"
          ? "h-[14px] w-[24px] after:-inset-x-[11px] after:-inset-y-[16px]"
          : "h-[18.4px] w-[32px] after:-inset-x-[7px] after:-inset-y-[14px]",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform group-data-[size=sm]/switch:size-3 data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0 rtl:data-checked:-translate-x-[calc(100%-2px)]"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
