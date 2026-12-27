// Vendored from shadcn/ui (`shadcn add button`, CLI 4.21.4, style base-vega), 2026-10-16. MIT, see
// packages/ui/NOTICE.md. Edited (shadcn/ui base-nova): compact visual heights (24/28/32/36 px) with
// invisible `::after` 44 px hit areas (padding-box math: 1 px border subtracts 2 px), Nova
// `rounded-lg`/`ring-ring/50` styling, `destructive` (tinted) + `destructive-solid`, `xs`/`sm`/
// `icon-xs`/`icon-sm` sizes, wrapping labels (no `whitespace-nowrap`), logical properties, light only.
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@shopblok/ui/lib/utils";

const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-center text-sm font-medium transition-all outline-none select-none after:absolute after:content-[''] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-[aria-haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive-foreground hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        "destructive-solid":
          "bg-destructive text-destructive-solid-foreground hover:bg-destructive/90 focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        xs: "min-h-6 gap-1 rounded-md px-2 py-0.5 text-xs after:inset-x-0 after:-inset-y-[11px] has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "min-h-7 gap-1 rounded-md px-2.5 py-1 text-[0.8rem] after:inset-x-0 after:-inset-y-[9px] has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        default:
          "min-h-8 gap-1.5 px-2.5 py-1 after:inset-x-0 after:-inset-y-[7px] has-data-[icon=inline-end]:pe-2 has-data-[icon=inline-start]:ps-2",
        lg: "min-h-9 gap-1.5 px-3 py-1.5 after:inset-x-0 after:-inset-y-[5px] has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5",
        "icon-xs": "size-6 rounded-md after:-inset-[11px] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 rounded-md after:-inset-[9px]",
        icon: "size-8 after:-inset-[7px]",
        "icon-lg": "size-9 after:-inset-[5px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
