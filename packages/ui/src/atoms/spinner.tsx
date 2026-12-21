// Vendored from shadcn/ui (`shadcn add spinner`, CLI 4.21.4, style base-vega), 2026-10-16. MIT, see
// packages/ui/NOTICE.md. Edited (SETUP.md, "shadcn and ReUI (T21)"): its accessible name is a
// required `label` prop instead of the hard-coded English "Loading" (D30: atoms take every string
// as a prop), stops spinning under reduced motion, and announces via a real text node inside
// `role="status"` unless explicitly decorative (`aria-hidden="true"`).
import type * as React from "react";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { Loader2Icon } from "lucide-react";

type SpinnerProps = Omit<React.ComponentProps<"svg">, "aria-label" | "role"> & {
  /** What is loading, read out by screen readers ("Loading", in the page's language). */
  label: string;
};

function Spinner({ className, label, "aria-hidden": ariaHidden, ...props }: SpinnerProps) {
  const iconClassName = cn("size-4 animate-spin motion-reduce:animate-none", className);
  if (ariaHidden === true || ariaHidden === "true") {
    return (
      <Loader2Icon data-slot="spinner" aria-hidden="true" className={iconClassName} {...props} />
    );
  }
  return (
    <span data-slot="spinner" role="status" className="relative inline-flex items-center">
      <Loader2Icon aria-hidden="true" className={iconClassName} {...props} />
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}

export { Spinner };
