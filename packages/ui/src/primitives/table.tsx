// Vendored from shadcn/ui (`shadcn add table`, CLI 4.21.4, style base-vega), 2026-10-17. MIT, see
// packages/ui/NOTICE.md. Edited (SETUP.md, "Primitives (T31)"): cells wrap their text (the kit's
// `whitespace-nowrap` let one long German or Greek header widen the whole table); a table wider
// than its container still scrolls sideways in `table-container`, and a column that must not break,
// such as a price, takes `whitespace-nowrap` itself. Logical properties (`text-start`, `pe-0`).
// No "use client": the file has no state and no events.
import type * as React from "react";
import { cn } from "@shopblok/ui/lib/utils";

function Table({
  className,
  scrollableLabel,
  ...props
}: React.ComponentProps<"table"> & {
  /** Accessible name for the scrollable region; adds `role="region"` and `aria-label`. */
  scrollableLabel?: string;
}) {
  return (
    <div
      data-slot="table-container"
      tabIndex={0}
      role={scrollableLabel ? "region" : undefined}
      aria-label={scrollableLabel}
      className="relative w-full overflow-x-auto rounded-sm outline-hidden focus-visible:ring-3 focus-visible:ring-ring"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...props} />;
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-start align-middle font-medium text-foreground [&:has([role=checkbox])]:pe-0",
        className,
      )}
      {...props}
    />
  );
}

function TableRowHeader({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      scope="row"
      data-slot="table-row-header"
      className={cn(
        "p-2 text-start align-middle font-medium text-foreground [&:has([role=checkbox])]:pe-0",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn("p-2 align-middle [&:has([role=checkbox])]:pe-0", className)}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRowHeader,
  TableRow,
  TableCell,
  TableCaption,
};
