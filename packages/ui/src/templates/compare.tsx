// Ours (M8 T123, D165): The shopper's side-by-side comparison page (`/compare`).
// Server component: renders the ComparisonTable with Availability, configured metadata rows, per-column
// Add-to-cart / Choose-options actions (`<form action>` / `<Link>`), and JS-free `<Link>` remove
// actions, or a centered empty state when fewer than two products are selected.
import type { Messages } from "@shopblok/i18n";
import type { ComparePage, CompareProduct } from "@shopblok/registry/contracts";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { ComparisonTable } from "@shopblok/ui/sections/comparison/parts";
import type { SectionProductsCopy } from "@shopblok/ui/sections/section-copy";
import { ScaleIcon, XIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import { StatusPage } from "./status-page";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

type CompareCopy = {
  compare: Messages["templates"]["compare"];
  comparison: Messages["sections"]["comparison"];
  products: SectionProductsCopy;
  inStock: Messages["atoms"]["stock"]["inStock"];
  outOfStock: Messages["atoms"]["stock"]["outOfStock"];
};

/** The comparison template's words from a whole catalog. */
function compareCopy(messages: Messages): CompareCopy {
  return {
    compare: messages.templates.compare,
    comparison: messages.sections.comparison,
    products: {
      card: messages.molecules.productCard,
      priceBlock: messages.molecules.priceBlock,
      carousel: messages.organisms.productCarousel,
      grid: messages.organisms.productGrid,
    },
    inStock: messages.atoms.stock.inStock,
    outOfStock: messages.atoms.stock.outOfStock,
  };
}

type CompareTemplateProps = ComparePage & {
  copy: CompareCopy;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** Server form action for single-variant products ("Add to cart"). */
  addToCartAction?: React.ComponentProps<"form">["action"];
  /** next/link's `prefetch` for every link; the design system passes `false`. */
  prefetch?: boolean | null;
  /** The element's id, the skip link's target. `main` unless given. */
  mainId?: string;
  /** `div` where the page has its `<main>` already (the design system's frame). */
  as?: "main" | "div";
  className?: string;
};

function CompareColumnAction({
  product,
  copy,
  addToCartAction,
  prefetch,
}: {
  product: CompareProduct;
  copy: CompareCopy;
  addToCartAction?: React.ComponentProps<"form">["action"];
  prefetch?: boolean | null;
}) {
  const canAdd =
    product.available &&
    product.variantCount === 1 &&
    product.variantId !== undefined &&
    addToCartAction !== undefined;

  return (
    <div data-slot="compare-column-actions" className="flex flex-col gap-2">
      {!product.available ? (
        <Button type="button" variant="outline" size="default" disabled className="w-full">
          {copy.compare.soldOut}
          <VisuallyHidden>: {product.title}</VisuallyHidden>
        </Button>
      ) : canAdd ? (
        <form action={addToCartAction}>
          <input type="hidden" name="variantId" value={product.variantId} />
          <input type="hidden" name="quantity" value="1" />
          <Button type="submit" size="default" data-slot="compare-add-to-cart" className="w-full">
            {copy.compare.addToCart}
            <VisuallyHidden>: {product.title}</VisuallyHidden>
          </Button>
        </form>
      ) : (
        <NextLink
          href={product.href as LinkHref}
          prefetch={prefetch}
          data-slot="compare-choose-options"
          className={cn(
            buttonVariants({ variant: "outline", size: "default" }),
            "relative w-full wrap-anywhere",
          )}
        >
          {copy.compare.chooseOptions}
          <VisuallyHidden>: {product.title}</VisuallyHidden>
        </NextLink>
      )}
    </div>
  );
}

function CompareTemplate({
  title,
  products,
  rows,
  storeHref,
  copy,
  locale,
  addToCartAction,
  prefetch,
  mainId = "main",
  as: Root = "main",
  className,
}: CompareTemplateProps) {
  if (products.length < 2) {
    return (
      <StatusPage
        slot="compare-template"
        icon={ScaleIcon}
        title={copy.compare.empty.title}
        body={copy.compare.empty.text}
        mainId={mainId}
        as={Root}
        className={className}
      >
        <NextLink
          href={storeHref as LinkHref}
          prefetch={prefetch}
          data-slot="compare-empty-action"
          className={cn(
            buttonVariants({ variant: "default", size: "lg" }),
            "max-w-full wrap-anywhere",
          )}
        >
          {copy.compare.empty.action}
        </NextLink>
      </StatusPage>
    );
  }

  const byId = new Map(products.map((product) => [product.id, product]));

  const allRows = [
    {
      label: copy.compare.stock,
      values: products.map((product) => (product.available ? copy.inStock : copy.outOfStock)),
    },
    ...rows,
  ];

  return (
    <Root
      id={mainId}
      data-slot="compare-template"
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 md:gap-8 md:py-8 lg:px-8",
        className,
      )}
    >
      <h1
        data-slot="compare-title"
        className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere md:text-3xl"
      >
        {title}
      </h1>
      <ComparisonTable
        heading={copy.compare.heading}
        products={products}
        rows={allRows}
        copy={{ products: copy.products, comparison: copy.comparison }}
        locale={locale}
        prefetch={prefetch}
        captionClassName="sr-only"
        imageClassName="w-32 md:w-40"
        headerActions={(product) => {
          const full = byId.get(product.id);
          return full === undefined ? null : (
            <NextLink
              href={full.removeHref as LinkHref}
              prefetch={prefetch}
              data-slot="compare-remove"
              data-product-id={full.id}
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-sm" }),
                "relative shrink-0 text-muted-foreground hover:text-foreground",
              )}
            >
              <XIcon aria-hidden="true" className="size-4" />
              <VisuallyHidden>
                {copy.compare.remove}: {full.title}
              </VisuallyHidden>
            </NextLink>
          );
        }}
        columnActions={(product) => {
          const full = byId.get(product.id);
          return full === undefined ? null : (
            <CompareColumnAction
              product={full}
              copy={copy}
              addToCartAction={addToCartAction}
              prefetch={prefetch}
            />
          );
        }}
      />
    </Root>
  );
}

export { compareCopy, CompareTemplate };
export type { CompareCopy, CompareTemplateProps };
