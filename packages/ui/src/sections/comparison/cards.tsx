// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a). The comparison's
// `cards` member: a card per product, each with its picture, its name (a link to its page), its
// price and the table's rows stacked as a description list under the editor's labels, one above the
// other on a phone and side by side from `md` (as many columns as products), so nothing scrolls
// sideways. The heading is the section's h2 and each product's name an h3 under it. A product
// without a value shows a dash, read as "Not specified". A server component.
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { Card } from "@shopblok/ui/primitives/card";
import { SectionFrame, SectionHeading } from "@shopblok/ui/sections/section-frame";
import { CheckIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import { ComparisonValue, PickBadge, ProductLink, type ComparisonSectionProps } from "./parts";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

/** Responsive columns: spacious 2-col on md and 3/4-col on desktop. */
const columns = [
  "md:grid-cols-2",
  "md:grid-cols-2 lg:grid-cols-3",
  "md:grid-cols-2 xl:grid-cols-4",
] as const;

function ComparisonCards({
  settings,
  heading,
  products,
  rows,
  pick,
  copy,
  locale,
  prefetch,
  className,
}: ComparisonSectionProps) {
  return (
    <SectionFrame
      data-variant="cards"
      settings={settings}
      slot="comparison-section"
      className={className}
      innerClassName="flex max-w-6xl flex-col gap-6"
    >
      <SectionHeading>{heading}</SectionHeading>
      <ul className={cn("grid grid-cols-1 gap-5", columns[products.length - 2])}>
        {products.map((product, index) => {
          const isPick = pick !== undefined && product.id === pick;
          return (
            <li key={product.id} data-slot="comparison-card" className="flex min-w-0">
              <Card
                className={cn(
                  "h-full w-full min-w-0 gap-4 rounded-xl p-5 ring-1 ring-foreground/10",
                  isPick && "border border-primary ring-2 ring-primary",
                )}
              >
                {isPick ? <PickBadge label={copy.comparison.pick} /> : null}
                {product.image === undefined ? null : (
                  <Image
                    src={product.image.src}
                    alt=""
                    ratio="square"
                    radius="lg"
                    sizes="(min-width: 768px) 25vw, 100vw"
                    className="w-32 md:w-full"
                  />
                )}
                <h3 className="min-w-0">
                  <ProductLink product={product} prefetch={prefetch} />
                </h3>
                <PriceBlock
                  price={product.price}
                  copy={copy.products.priceBlock}
                  locale={locale}
                  className="tabular-nums"
                />
                {rows.length === 0 ? null : (
                  <dl className="flex flex-col border-t border-border text-sm">
                    {rows.map((row, rowIndex) => {
                      const value = row.values[index] ?? null;
                      return (
                        <div
                          key={`${rowIndex} ${row.label}`}
                          className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-border py-2.5"
                        >
                          <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere">
                            {row.label}
                          </dt>
                          <dd className="inline-flex min-w-0 items-start gap-1.5 text-end wrap-anywhere">
                            {value === null ? null : (
                              <CheckIcon
                                aria-hidden="true"
                                className="mt-0.5 size-4 shrink-0 text-success"
                              />
                            )}
                            <span>
                              <ComparisonValue value={value} missing={copy.comparison.missing} />
                            </span>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
                <NextLink
                  href={product.href as LinkHref}
                  prefetch={prefetch}
                  className={cn(
                    buttonVariants({ variant: isPick ? "default" : "outline", size: "default" }),
                    "relative mt-auto w-full wrap-anywhere",
                  )}
                >
                  {copy.products.card.quickAdd.chooseOptions}
                  <VisuallyHidden>: {product.title}</VisuallyHidden>
                </NextLink>
              </Card>
            </li>
          );
        })}
      </ul>
    </SectionFrame>
  );
}

export { ComparisonCards };
