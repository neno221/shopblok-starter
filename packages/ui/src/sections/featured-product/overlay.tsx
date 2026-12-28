// Ours (T81, SETUP.md "Catalog block variants (T81)"; M5 plan §1a, D100). shadcn/ui base-nova full-bleed
// `overlay` spotlight: `rounded-xl overflow-hidden` image filling a grid cell with a semantic
// bottom gradient scrim (`from-overlay`) and `overlayTokens` (plus price token remaps) so overlaid
// text, rating, price and the `lg` button keep WCAG AA contrast over bright photos. A server
// component.
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { CardBadges, CardRating, cardBadges } from "@shopblok/ui/molecules/product-card/parts";
import { SectionFrame, SectionHeading } from "@shopblok/ui/sections/section-frame";
import NextLink from "next/link";
import type * as React from "react";
import { overlayTokens } from "../overlay-tokens";
import type { FeaturedProductSectionProps } from "./standard";

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function FeaturedProductOverlay({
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
      data-variant="overlay"
      settings={settings}
      slot="featured-product-section"
      className={className}
    >
      <div className="group/featured-media grid grid-cols-1 overflow-hidden rounded-xl bg-muted">
        <Image
          src={image.src}
          alt={image.alt}
          ratio="landscape"
          radius="none"
          sizes="(min-width: 1280px) 1200px, 100vw"
          className="col-start-1 row-start-1 h-full min-h-[26rem] w-full md:aspect-auto md:min-h-[34rem]"
          imageClassName="transition-transform duration-500 ease-out group-hover/featured-media:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/featured-media:scale-100"
          data-slot="featured-product-image"
        />
        <div
          data-slot="featured-product-card"
          className={cn(
            "relative z-10 col-start-1 row-start-1 flex min-w-0 flex-col justify-end bg-linear-to-t from-overlay via-overlay/90 to-transparent p-6 pt-24 md:p-8 lg:p-10",
            overlayTokens,
            "[--price:var(--overlay-foreground)] [--price-original:var(--overlay-foreground)] [--price-sale:var(--overlay-foreground)]",
          )}
        >
          <div className="flex max-w-xl min-w-0 flex-col items-start gap-4">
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
              <div className="flex max-w-prose flex-col gap-3 text-base text-pretty wrap-anywhere text-overlay-foreground">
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
        </div>
      </div>
    </SectionFrame>
  );
}

export { FeaturedProductOverlay };
