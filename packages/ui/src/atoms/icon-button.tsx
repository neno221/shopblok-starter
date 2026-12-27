// Ours, on the tokens (T23; shadcn/ui base-nova). Button's icon sizes: `xs` (24 px), `sm` (28 px),
// `default` (32 px), `lg` (36 px), each with an invisible 44 × 44 px `::after` hit area. Its
// accessible name, `label`, is a required prop (D30), and the icon inside is decoration.
import type * as React from "react";
import { Button } from "@shopblok/ui/atoms/button";

const iconSizes = {
  xs: "icon-xs",
  sm: "icon-sm",
  default: "icon",
  lg: "icon-lg",
} as const;

type IconButtonProps = Omit<
  React.ComponentProps<typeof Button>,
  "size" | "children" | "aria-label" | "aria-labelledby" | "title"
> & {
  /** The button's accessible name ("Add to wishlist", in the page's language). */
  label: string;
  /** The icon, as an `Icon` or a Lucide element. It is hidden from assistive technology. */
  children: React.ReactNode;
  size?: keyof typeof iconSizes;
};

function IconButton({ label, children, size = "default", ...props }: IconButtonProps) {
  return (
    <Button
      data-slot="icon-button"
      {...props}
      size={iconSizes[size]}
      aria-label={label}
    >
      <span aria-hidden="true" className="contents">
        {children}
      </span>
    </Button>
  );
}

export { IconButton };
export type { IconButtonProps };
