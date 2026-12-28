// Vendored from shadcn/ui (`shadcn add badge`, CLI 4.21.4, style base-vega), 2026-10-16. MIT, see
// packages/ui/NOTICE.md. Edited: Shopblok `solid`, `light`, and `outline` semantic tone variants
// styled for shadcn/ui base-nova, plus `size` (`xs`–`xl`) and `radius` (`default` | `full`, default
// `full`). Long text wraps (no `whitespace-nowrap`), logical properties, light only (no `dark:`).
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@shopblok/ui/lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex w-fit max-w-full shrink-0 items-center justify-center overflow-hidden border border-transparent text-center font-medium transition-all focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&>svg]:pointer-events-none",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive-foreground focus-visible:ring-destructive/20 [a]:hover:bg-destructive/20",
        "destructive-solid":
          "bg-destructive text-destructive-solid-foreground focus-visible:ring-destructive/20 [a]:hover:bg-destructive/90",
        outline:
          "border-border bg-transparent text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost: "hover:bg-muted hover:text-muted-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        success: "bg-success text-success-solid-foreground [a]:hover:bg-success/90",
        warning: "bg-warning text-warning-foreground [a]:hover:bg-warning/90",
        info: "bg-info text-info-solid-foreground [a]:hover:bg-info/90",
        invert: "bg-invert text-invert-foreground [a]:hover:bg-invert/90",
        "primary-light": "border-primary/15 bg-primary/10 text-primary",
        "success-light": "border-success/15 bg-success/10 text-success-foreground",
        "warning-light": "border-warning/15 bg-warning/10 text-warning-foreground",
        "info-light": "border-info/15 bg-info/10 text-info-foreground",
        "destructive-light": "border-destructive/15 bg-destructive/10 text-destructive-foreground",
        "invert-light": "border-invert/15 bg-invert/10 text-invert",
        "primary-outline": "border-primary/30 bg-transparent text-primary",
        "success-outline": "border-success/30 bg-transparent text-success-foreground",
        "warning-outline": "border-warning/30 bg-transparent text-warning-foreground",
        "info-outline": "border-info/30 bg-transparent text-info-foreground",
        "destructive-outline": "border-destructive/30 bg-transparent text-destructive-foreground",
        "invert-outline": "border-invert/30 bg-transparent text-invert",
      },
      size: {
        xs: "min-h-4.5 min-w-4.5 gap-0.5 px-1 py-px text-[0.625rem] leading-none [&>svg]:size-2.5!",
        sm: "min-h-5 min-w-5 gap-1 px-1.5 py-px text-[0.6875rem] leading-none [&>svg]:size-3!",
        default: "min-h-5 min-w-5 gap-1 px-1.5 py-px text-xs leading-none [&>svg]:size-3!",
        lg: "min-h-6 min-w-6 gap-1.5 px-2 py-0.5 text-xs [&>svg]:size-3.5!",
        xl: "min-h-7 min-w-7 gap-1.5 px-2.5 py-0.5 text-sm [&>svg]:size-4!",
      },
      radius: {
        default: "rounded-sm",
        full: "rounded-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
      radius: "full",
    },
  },
);

function Badge({
  className,
  variant = "default",
  size = "default",
  radius = "full",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, size, radius }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
      size,
      radius,
    },
  });
}

export { Badge, badgeVariants };
