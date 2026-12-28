// Ours — framed container primitive styled with shadcn/ui base-nova tokens (light only, logical properties).
// No "use client": pure layout markup with no hooks or event handlers.
import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@shopblok/ui/lib/utils";

const frameVariants = cva(
  "relative flex flex-col bg-clip-padding rounded-xl [--frame-radius:var(--radius-xl)] [--frame-px:0.1875rem] [--frame-py:0.1875rem] [--frame-panel-radius:calc(var(--frame-radius)-var(--frame-px)-1px)] [--frame-panel-bg:var(--card)] [--frame-panel-border-color:var(--border)] [--frame-border-color:var(--border)] [--frame-panel-px:1rem] [--frame-panel-py:1rem] p-[3px]",
  {
    variants: {
      variant: {
        default: "border border-(--frame-border-color) bg-muted/50",
        ghost: "border border-transparent bg-transparent",
      },
      spacing: {
        sm: "gap-0.5",
        default: "gap-[3px]",
        lg: "gap-2",
      },
      stacked: {
        true: "gap-0 *:data-[slot=frame-panel]:rounded-none [&>[data-slot=frame-panel]:not([data-slot=frame-panel]+[data-slot=frame-panel])]:rounded-t-(--frame-panel-radius) [&>[data-slot=frame-panel]:not(:has(+[data-slot=frame-panel]))]:rounded-b-(--frame-panel-radius) [&>[data-slot=frame-panel]+[data-slot=frame-panel]]:border-t-0 [&>[data-slot=frame-panel]+[data-slot=frame-panel]]:rounded-t-none",
        false: "",
      },
      dense: {
        true: "p-0 [--frame-px:0px] [--frame-py:0px] [--frame-panel-radius:calc(var(--frame-radius)-1px)]",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      spacing: "default",
      stacked: false,
      dense: false,
    },
  },
);

type FrameProps = React.ComponentProps<"div"> & VariantProps<typeof frameVariants>;

function Frame({
  className,
  variant = "default",
  spacing = "default",
  stacked = false,
  dense = false,
  ...props
}: FrameProps) {
  return (
    <div
      data-slot="frame"
      data-variant={variant}
      data-spacing={spacing}
      data-stacked={stacked ? "true" : undefined}
      data-dense={dense ? "true" : undefined}
      className={cn(frameVariants({ variant, spacing, stacked, dense }), className)}
      {...props}
    />
  );
}

function FramePanel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-panel"
      className={cn(
        "relative grow overflow-hidden rounded-(--frame-panel-radius) border border-(--frame-panel-border-color) bg-(--frame-panel-bg) bg-clip-padding px-(--frame-panel-px) py-(--frame-panel-py) shadow-xs",
        className,
      )}
      {...props}
    />
  );
}

function FrameHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-header"
      className={cn("flex flex-col gap-0.5 px-4 py-2", className)}
      {...props}
    />
  );
}

function FrameTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-title"
      className={cn("text-sm font-semibold", className)}
      {...props}
    />
  );
}

function FrameDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function FrameFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="frame-footer"
      className={cn("flex flex-col gap-1 px-4 py-2", className)}
      {...props}
    />
  );
}

export { Frame, FramePanel, FrameHeader, FrameTitle, FrameDescription, FrameFooter };
