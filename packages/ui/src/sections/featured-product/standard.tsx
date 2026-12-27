// Ours (T64, SETUP.md "Commerce blocks (T64)"; SPEC §7.4 `featuredProduct`; styled for shadcn/ui base-nova)
// spotlight: `Card` (`p-5 md:p-6 rounded-xl ring-1 ring-foreground/10`), split 2-col with tall
// `bg-muted rounded-lg` photo (subtle hover zoom), Nova badges, rating, large bold price, editor's
// words and `lg` button link. The section's heading, when present, is `<h2>` and the product name
// `<h3>`; without one the name is `<h2>`. A server component.
import type { FeaturedProductSection as FeaturedProductSectionData } from "@shopblok/registry/contracts";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { CardBadges, CardRating, cardBadges } from "@shopblok/ui/molecules/product-card/parts";
import { Card } from "@shopblok/ui/primitives/card";
import type { SectionsCopy } from "@shopblok/ui/sections/section-copy";
import { SectionFrame, SectionHeading } from "@shopblok/ui/sections/section-frame";
import NextLink from "next/link";
import type * as React from "react";

type FeaturedProductSectionProps = FeaturedProductSectionData & {
  copy: Pick<SectionsCopy, "products" | "featuredProduct">;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** next/link's `prefetch`; the design system passes `false`. */
  prefetch?: boolean | null;
  className?: string;
};

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function FeaturedProductStandard({
  settings,
  heading,
  product,
  image,
  text,
  copy,
  locale,
  prefetch,
  className,
}: FeaturedProductSectionProps) {
  const Name = heading === undefined ? "h2" : "h3";
  return (
    <SectionFrame
      data-variant="standard"
      settings={settings}
      slot="featured-product-section"
      className={className}
    >
      <Card className="grid grid-cols-1 items-center gap-6 rounded-xl bg-card p-5 ring-1 ring-foreground/10 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] md:p-6 lg:gap-8">
        <div className="group/featured-media overflow-hidden rounded-lg bg-muted">
          <Image
            src={image.src}
            alt={image.alt}
            ratio="tall"
            radius="lg"
            sizes="(min-width: 1280px) 520px, (min-width: 768px) 45vw, 100vw"
            className="w-full"
            imageClassName="transition-transform duration-500 ease-out group-hover/featured-media:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/featured-media:scale-100"
          />
        </div>
        <div className="flex min-w-0 flex-col items-start gap-4">
          <CardBadges badges={cardBadges(product, copy.products.card)} />
          {heading === undefined ? null : <SectionHeading>{heading}</SectionHeading>}
          <Name
            data-slot="featured-product-name"
            className={cn(
              "font-semibold tracking-tight text-balance wrap-anywhere",
              heading === undefined ? "text-2xl md:text-3xl" : "text-xl md:text-2xl",
            )}
          >
            {product.title}
          </Name>
          <CardRating product={product} copy={copy.products} locale={locale} />
          <PriceBlock
            price={product.price}
            copy={copy.products.priceBlock}
            locale={locale}
            size="lg"
          />
          {text === undefined ? null : (
            <div className="flex max-w-prose flex-col gap-3 text-base text-pretty wrap-anywhere text-muted-foreground">
              {text.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}
          <NextLink
            href={product.href as LinkHref}
            prefetch={prefetch}
            data-slot="featured-product-link"
            className={cn(buttonVariants({ size: "lg" }), "max-w-full wrap-anywhere")}
          >
            {copy.featuredProduct.view}
          </NextLink>
        </div>
      </Card>
    </SectionFrame>
  );
}

export { FeaturedProductStandard };
export type { FeaturedProductSectionProps };
