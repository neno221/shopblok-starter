// Ours (T81, SETUP.md "Catalog block variants (T81)"; M5 plan §1a, D100). shadcn/ui base-nova spotlight
// `gallery` member: `Card` (`p-5 md:p-6 rounded-xl ring-1 ring-foreground/10`) framing the main
// `rounded-lg bg-muted` picture and up to four thumbnails beside Nova badges, heading, name,
// rating, large bold price, editor's words and `lg` button link. All pictures render at once with
// no client state. A server component.
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { CardBadges, CardRating, cardBadges } from "@shopblok/ui/molecules/product-card/parts";
import { Card } from "@shopblok/ui/primitives/card";
import { SectionFrame, SectionHeading } from "@shopblok/ui/sections/section-frame";
import NextLink from "next/link";
import type * as React from "react";
import type { FeaturedProductSectionProps } from "./standard";

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function FeaturedProductGallery({
  settings,
  heading,
  product,
  image,
  gallery,
  text,
  copy,
  locale,
  prefetch,
  className,
}: FeaturedProductSectionProps) {
  const [main = image, ...more] = gallery ?? [image];
  const Name = heading === undefined ? "h2" : "h3";
  return (
    <SectionFrame
      data-variant="gallery"
      settings={settings}
      slot="featured-product-section"
      className={className}
    >
      <Card className="grid grid-cols-1 items-start gap-6 rounded-xl bg-card p-5 ring-1 ring-foreground/10 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] md:p-6 lg:gap-8">
        <div data-slot="featured-product-gallery" className="flex min-w-0 flex-col gap-3">
          <div className="group/featured-media overflow-hidden rounded-lg bg-muted">
            <Image
              src={main.src}
              alt={main.alt}
              ratio="square"
              radius="lg"
              sizes="(min-width: 1280px) 520px, (min-width: 768px) 45vw, 100vw"
              className="w-full"
              imageClassName="transition-transform duration-500 ease-out group-hover/featured-media:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/featured-media:scale-100"
            />
          </div>
          {more.length === 0 ? null : (
            <ul className="grid grid-cols-4 gap-2.5">
              {more.slice(0, 4).map((picture, index) => (
                <li
                  key={`${index} ${picture.src}`}
                  className="group/featured-thumb min-w-0 overflow-hidden rounded-lg bg-muted"
                >
                  <Image
                    src={picture.src}
                    alt={picture.alt}
                    ratio="square"
                    radius="lg"
                    sizes="(min-width: 1280px) 130px, (min-width: 768px) 11vw, 25vw"
                    className="w-full"
                    imageClassName="transition-transform duration-500 ease-out group-hover/featured-thumb:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/featured-thumb:scale-100"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-4 md:sticky md:top-24">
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

export { FeaturedProductGallery };
