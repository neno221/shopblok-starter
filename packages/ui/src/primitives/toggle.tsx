// Vendored from shadcn/ui (`shadcn add toggle-group` brought it in as a registry dependency; CLI
// 4.21.4, style base-vega), 2026-10-17. MIT, see packages/ui/NOTICE.md. Edited for shadcn/ui base-nova (and
// SETUP.md "Primitives (T31)"): visual heights match Nova (`sm`: `min-h-7`, `default`: `min-h-8`,
// `lg`: `min-h-9`) with a 1 px border and `::after` extending each size to a 44 px vertical hit
// area (`-inset-y-[9px]`, `-inset-y-[7px]`, `-inset-y-[5px]`, D32); long labels wrap (no
// `whitespace-nowrap`); focus ring uses Nova `ring-3 ring-ring/50` with no ring tint when invalid;
// a pressed toggle is filled with `primary`; logical padding; light only (no `dark:`). No
// "use client": `toggleVariants` stays callable from server and client components alike.
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@shopblok/ui/lib/utils";

const toggleVariants = cva(
  "group/toggle relative inline-flex items-center justify-center gap-1 rounded-lg border border-transparent text-center text-sm font-medium transition-[color,box-shadow] outline-none after:absolute after:inset-x-0 after:content-[''] hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/80 aria-pressed:hover:text-primary-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border-input bg-transparent",
      },
      size: {
        sm: "min-h-7 min-w-7 rounded-md px-2 py-1 text-xs after:-inset-y-[9px] has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5",
        default:
          "min-h-8 min-w-8 px-2.5 py-1 after:-inset-y-[7px] has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        lg: "min-h-9 min-w-9 px-3 py-1.5 after:-inset-y-[5px] has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
