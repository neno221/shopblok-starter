// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; D99). What the comparison's
// members share, moved out of `standard.tsx` (T64) with the same classes, so the first member's
// pixels are unchanged: the props, a product's picture and link, a missing value, and the table
// itself, which `highlight` draws with one column set apart (`pick`). Server components.
import type {
  ComparisonProduct,
  ComparisonSection as ComparisonSectionData,
} from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Image } from "@shopblok/ui/atoms/image";
import { Link } from "@shopblok/ui/atoms/link";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import {
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@shopblok/ui/primitives/table";
import type { SectionsCopy } from "@shopblok/ui/sections/section-copy";
import { useId } from "react";
import type * as React from "react";

type ComparisonSectionProps = ComparisonSectionData & {
  copy: Pick<SectionsCopy, "products" | "comparison">;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** next/link's `prefetch`; the design system passes `false`. */
  prefetch?: boolean | null;
  /** Optional className for `<caption>` (e.g. visually hidden when a template renders its own `<h1>`). */
  captionClassName?: string;
  /** Optional width classes for header product thumbnails. */
  imageClassName?: string;
  /** Optional action control rendered in each product column's header (e.g. remove X). */
  headerActions?: (product: ComparisonProduct) => React.ReactNode;
  /** Optional footer actions cell rendered per product column. */
  columnActions?: (product: ComparisonProduct) => React.ReactNode;
  className?: string;
};

const CELL = "border-b border-border px-4 py-3 text-start align-top wrap-anywhere";

/** The pick's cells: the muted fill between two rules in the primary colour. */
const PICKED = "border-x-2 border-x-primary bg-muted/60";

/** A product's name, as a link to its page. */
function ProductLink({
  product,
  prefetch,
  className,
}: {
  product: ComparisonProduct;
  prefetch?: boolean | null;
  className?: string;
}) {
  return (
    <Link
      href={product.href as React.ComponentProps<typeof Link>["href"]}
      prefetch={prefetch}
      variant="standalone"
      className={cn("text-sm leading-snug font-semibold", className)}
    >
      {product.title}
    </Link>
  );
}

/** A value, or a dash read as "Not specified". */
function ComparisonValue({ value, missing }: { value: string | null; missing: string }) {
  return (
    value ?? (
      <>
        <span aria-hidden="true">—</span>
        <VisuallyHidden>{missing}</VisuallyHidden>
      </>
    )
  );
}

/** The pick's badge, inside its column's header so a screen reader says it with the product. */
function PickBadge({ label, className }: { label: string; className?: string }) {
  return (
    <Badge
      data-slot="comparison-pick"
      variant="default"
      size="sm"
      radius="default"
      className={className}
    >
      {label}
    </Badge>
  );
}

/**
 * The table: captioned by the heading, a column per product headed by its picture and its link,
 * then the price and the editor's rows. It scrolls sideways in its own focusable box on a narrow
 * screen (a group named by the caption). With `pick`, that product's column is set apart (its
 * cells on the muted fill between two rules) and its header says it is the pick.
 */
function ComparisonTable({
  heading,
  products,
  rows,
  pick,
  copy,
  locale,
  prefetch,
  captionClassName,
  imageClassName = "w-24 md:w-32",
  headerActions,
  columnActions,
}: ComparisonSectionProps) {
  const captionId = useId();
  const picked = (product: ComparisonProduct | undefined) =>
    pick !== undefined && product?.id === pick;
  const captionHidden = captionClassName?.includes("sr-only") ?? false;
  const lastBodyRow = columnActions === undefined && rows.length > 0 ? rows.length - 1 : -1;
  return (
    <div
      data-slot="table-container"
      role="group"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable table container must be keyboard-focusable (axe scrollable-region-focusable)
      tabIndex={0}
      aria-labelledby={captionId}
      className="@container relative w-full overflow-x-auto rounded-xl border border-border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <table data-slot="comparison-table" className="w-full min-w-xl table-fixed caption-top text-sm">
        <caption
          id={captionId}
          className={cn(
            !captionHidden &&
              "border-b border-border px-4 pt-5 pb-4 text-start text-xl font-semibold tracking-tight text-balance wrap-anywhere md:text-2xl",
            captionClassName,
          )}
        >
          {/* The caption is as wide as the table, which is wider than a phone: its words keep to
              the box's visible width and stay in view while the table scrolls (W7 review item 7,
              the Greek heading cut at 375 px). */}
          <span className="sticky start-0 block max-w-[100cqw]">{heading}</span>
        </caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableCell className="w-36 border-b border-border px-4 py-3" />
            {products.map((product) => (
              <TableHead
                key={product.id}
                scope="col"
                className={cn(
                  CELL,
                  "h-auto text-foreground",
                  // With a pick, every header keeps the badge's row, so the pictures line up.
                  pick !== undefined && "relative pt-10",
                  picked(product) && cn(PICKED, "border-t-2 border-t-primary"),
                )}
              >
                {picked(product) ? (
                  <PickBadge label={copy.comparison.pick} className="absolute start-4 top-3" />
                ) : null}
                <span className="flex flex-col items-start gap-2.5">
                  {product.image !== undefined || headerActions !== undefined ? (
                    <span className="flex w-full items-start justify-between gap-2">
                      {product.image === undefined ? (
                        <span
                          aria-hidden="true"
                          className={cn("block aspect-square rounded-lg bg-muted", imageClassName)}
                        />
                      ) : (
                        <Image
                          src={product.image.src}
                          alt=""
                          ratio="square"
                          radius="lg"
                          sizes="(min-width: 768px) 160px, 128px"
                          className={imageClassName}
                        />
                      )}
                      {headerActions?.(product)}
                    </span>
                  ) : null}
                  <ProductLink product={product} prefetch={prefetch} />
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow className="hover:bg-muted/40">
            <TableHead
              scope="row"
              className={cn(
                CELL,
                "h-auto text-xs font-medium tracking-wide text-muted-foreground uppercase",
                columnActions === undefined && rows.length === 0 && "border-b-0",
              )}
            >
              {copy.comparison.price}
            </TableHead>
            {products.map((product) => (
              <TableCell
                key={product.id}
                className={cn(
                  CELL,
                  "tabular-nums",
                  picked(product) && PICKED,
                  columnActions === undefined &&
                    rows.length === 0 &&
                    (picked(product) ? "border-b-2 border-b-primary" : "border-b-0"),
                )}
              >
                <PriceBlock
                  price={product.price}
                  copy={copy.products.priceBlock}
                  locale={locale}
                  className="tabular-nums"
                />
              </TableCell>
            ))}
          </TableRow>
          {rows.map((row, rowIndex) => (
            <TableRow key={`${rowIndex} ${row.label}`} className="hover:bg-muted/40">
              <TableHead
                scope="row"
                className={cn(
                  CELL,
                  "h-auto text-xs font-medium tracking-wide text-muted-foreground uppercase",
                  rowIndex === lastBodyRow && "border-b-0",
                )}
              >
                {row.label}
              </TableHead>
              {row.values.map((value, index) => (
                <TableCell
                  key={products[index]?.id ?? index}
                  className={cn(
                    CELL,
                    picked(products[index]) && PICKED,
                    rowIndex === lastBodyRow &&
                      (picked(products[index]) ? "border-b-2 border-b-primary" : "border-b-0"),
                  )}
                >
                  <ComparisonValue value={value} missing={copy.comparison.missing} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        {columnActions === undefined ? null : (
          <TableFooter className="bg-transparent">
            <TableRow className="border-b-0 hover:bg-transparent">
              <TableCell className={cn(CELL, "border-b-0")} />
              {products.map((product) => (
                <TableCell
                  key={product.id}
                  className={cn(
                    CELL,
                    picked(product) ? cn(PICKED, "border-b-2 border-b-primary") : "border-b-0",
                  )}
                >
                  {columnActions(product)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        )}
      </table>
    </div>
  );
}

export { CELL, ComparisonTable, ComparisonValue, PickBadge, ProductLink };
export type { ComparisonSectionProps };
