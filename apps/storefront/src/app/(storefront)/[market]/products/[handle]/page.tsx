import type { Messages } from "@shopblok/i18n";
import type { ProductCard } from "@shopblok/registry/contracts";
import {
  PRODUCT_DETAIL_IDS,
  ProductDetailTemplate,
  galleryLayoutFor,
  productDetailCopy,
} from "@shopblok/ui/templates/product-detail";
import { BuyBox } from "@shopblok/ui/organisms/buy-box";
import { MobileStickyATC } from "@shopblok/ui/organisms/mobile-sticky-atc";
import { ProductGallery } from "@shopblok/ui/organisms/product-gallery";
import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { getMessages } from "next-intl/server";
import { cache, Suspense } from "react";
import { catalogSections } from "../../../../../components/cms/catalog-sections";
import { BuyBoxIsland } from "../../../../../components/pdp/buy-box-island";
import { GalleryIsland } from "../../../../../components/pdp/gallery-island";
import { ReloadOnSave } from "../../../../../components/cms/reload-on-save";
import { CmsRichText } from "../../../../../components/cms/rich-text";
import { RecentlyViewed } from "../../../../../components/pdp/recently-viewed";
import { getShellData } from "../../../../../components/shell/shell-data";
import { productPageShopText } from "../../../../../lib/cms/product-page";
import { cmsOrNull } from "../../../../../lib/cms/read";
import { shellPaths } from "../../../../../lib/cms/shell";
import { readSiteSettings } from "../../../../../lib/cms/site";
import { getCurrentMarket } from "../../../../../lib/current-market";
import { getMarketContext, type MarketContext } from "../../../../../lib/market-context";
import { hreflangAlternates } from "../../../../../lib/markets/hreflang";
import { listProductHandles, listProductsByIds } from "../../../../../lib/medusa/products";
import { regionStripeKey } from "../../../../../lib/medusa/payment";
import { getProductRatings, getProductReviews } from "../../../../../lib/medusa/reviews";
import { searchProducts } from "../../../../../lib/medusa/search";
import { PLACEHOLDER_HANDLE, productHandlesToPrerender } from "../../../../../lib/prerender";
import {
  priceValidUntil,
  readMarketProduct,
  type MarketProduct,
} from "../../../../../lib/product-read";
import {
  jsonLdText,
  metaDescription,
  productJsonLd,
  shareableImage,
  siteBase,
} from "../../../../../lib/seo/product";
import { withSeo } from "../../../../../lib/seo/meta";
import { SHELL_PREFETCH } from "../../../../../lib/site";
import { toProductCard } from "../../../../../lib/view-models/product";
import {
  INFO_SECTION,
  RELATED_PRODUCTS,
  toProductDetailPage,
} from "../../../../../lib/view-models/product-page";
import { toReviewsSection, withCardRatings } from "../../../../../lib/view-models/reviews";

// D58, D61 (T49): the product page, in the static shell. Everything the server draws comes from
// `cached()` entries (the product, the related products, the map, the region), so the route is
// `ensureStatic = "navigation"`: a `cookies()`, a `connection()` or an uncached read anywhere in it
// fails the build. `notFound()` is called before any `Suspense`, so a missing product is a real 404.
// What follows the visitor is an island: the buy box and the gallery read `?variant=` in the
// browser (each in a `Suspense` whose fallback is the server's default choice), and the recently
// viewed row reads `localStorage`.
// T69 (D83, D78): the product's own content from Payload (its rich description, its pictures after
// Medusa's) and the shop's notes and delivery text from `site-settings`, read by the market's
// language in the same shell; without a database, or before the sync has written the product,
// the page is Medusa's and `site.ts`'s as in M3.
// T87 (D104): the product's sections (its own, the `templates` global's or none) after the
// information and before the reviews, from cached reads tagged with the product and the global.

export const ensureStatic = "navigation";
// W5: no instant-navigation check for a page that reads its path first (SETUP.md, "W5 fixes").
export const instant = false;

type Params = { market: string; handle: string };
type Props = { params: Promise<Params> };

/** D58: the first `STOREFRONT_PRERENDER_PRODUCTS` handles, or the stand-in's placeholder. */
export async function generateStaticParams(): Promise<{ handle: string }[]> {
  const handles = await productHandlesToPrerender(listProductHandles);
  return handles.map((handle) => ({ handle }));
}

type PageData = MarketProduct & {
  context: MarketContext;
  messages: Messages;
  /** Draft Mode is on: an editor's preview, where `site-settings` is read as its draft. */
  draft: boolean;
};

/** The product and its market, or `null` for a page that is a 404. Shared by the page and metadata. */
const readPage = cache(async (handle: string): Promise<PageData | null> => {
  // The stand-in's placeholder asks Medusa nothing: a build without it renders this 404 (D10).
  if (handle === PLACEHOLDER_HANDLE) return null;
  const [market, { isEnabled: draft }] = await Promise.all([getCurrentMarket(), draftMode()]);
  const [context, messages] = await Promise.all([getMarketContext(market.key), getMessages()]);
  if (context === null) return null;
  const read = await readMarketProduct(context, messages, handle, { draft, from: "product page" });
  return read === null ? null : { ...read, context, messages, draft };
});

/** The same category's first products, without this one (D61). */
async function readRelated(
  { context, product }: PageData,
  reviewsOn: boolean,
): Promise<ProductCard[]> {
  const [category] = product.categories;
  if (category === undefined) return [];
  const query = {
    regionId: context.region.id,
    locale: context.market.medusaLocale,
  };
  const result = await searchProducts({
    locale: query.locale,
    currencyCode: context.region.currencyCode,
    query: "",
    filters: { categoryIds: [category.id] },
    sort: "relevance",
    page: 1,
    pageSize: RELATED_PRODUCTS + 1,
  });
  const ids = result.ids.filter((id) => id !== product.id).slice(0, RELATED_PRODUCTS);
  if (ids.length === 0) return [];
  const products = await listProductsByIds(ids, query);
  const cards = products.flatMap((each) => toProductCard(each, context.hrefs) ?? []);
  if (!reviewsOn || cards.length === 0) return cards;
  const ratings = await getProductRatings(cards.map((card) => card.id));
  return withCardRatings(cards, ratings);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const page = await readPage(handle);
  // A missing product's metadata is the not-found file's (its tab title, T78): Next reads it only
  // when `notFound()` is called here too, not when the page alone calls it.
  if (page === null) notFound();
  const { context, detail, content } = page;
  const { settings } = await getShellData();
  const path = `/products/${encodeURIComponent(detail.handle)}`;
  const description = metaDescription(detail.description);
  const [first] = detail.media;
  const image = first === undefined ? undefined : shareableImage(first.src, siteBase());
  // D82: the product's own SEO fields (T69's content) first, then Medusa's, then the site's.
  return withSeo(
    {
      title: detail.title,
      ...(description === "" ? {} : { description }),
      alternates: {
        // The base PDP: `?variant=` names a choice of this page, never a page of its own (SPEC §12).
        canonical: detail.href,
        languages: hreflangAlternates(path, context.map),
      },
      openGraph: {
        type: "website",
        title: detail.title,
        url: detail.href,
        ...(description === "" ? {} : { description }),
        ...(image === undefined || first === undefined
          ? {}
          : {
              images: [
                {
                  url: image,
                  width: first.width,
                  height: first.height,
                  alt: first.alt,
                },
              ],
            }),
      },
    },
    content?.meta,
    settings.seo,
  );
}

export default async function ProductPage({ params }: Props) {
  const { handle } = await params;
  const page = await readPage(handle);
  if (page === null) notFound();
  const { context, messages, product, detail, draft } = page;
  const { market } = context;
  const { categories, pages, templates, features, reviewsPolicy } = await getShellData();
  const [related, settings, sections, validUntil, stripeKey, reviewsDto] = await Promise.all([
    readRelated(page, features.reviews),
    cmsOrNull(readSiteSettings({ market, draft }), "product page: site.ts's notes"),
    // T87 (D104): the product's own sections, the `templates` global's or none.
    catalogSections({
      owner: { kind: "products", handle: detail.handle },
      context,
      messages,
      draft,
    }),
    // M7 D147 (T110): the day each sale price ends, the offers' `priceValidUntil`.
    priceValidUntil(product),
    templates.productPageExpress ? regionStripeKey(context.region.id) : Promise.resolve(null),
    features.reviews ? getProductReviews(product.id, detail.handle, 1) : Promise.resolve(null),
  ]);
  const reviewsSection =
    reviewsDto === null
      ? undefined
      : toReviewsSection(reviewsDto, 1, {
          writeHref: context.url(`/products/${encodeURIComponent(detail.handle)}/review`),
          ...(reviewsPolicy === undefined ? {} : { policy: reviewsPolicy }),
        });
  const detailWithRating =
    reviewsDto !== null && reviewsDto.summary.count > 0
      ? { ...detail, rating: reviewsDto.summary }
      : detail;
  const shop = productPageShopText(settings, market.language);
  const description = page.content?.description ?? null;
  const headings = messages.templates.productDetail;
  const content = toProductDetailPage(detailWithRating, related, {
    headings,
    notes: shop.notes,
    delivery:
      shop.delivery === null
        ? null
        : shop.delivery.kind === "rich"
          ? "rich"
          : shop.delivery.paragraphs,
    richDescription: description !== null,
    ...(reviewsSection === undefined ? {} : { reviews: reviewsSection }),
  });
  // The rich texts' links resolve in this market, a category's to its whole path (`shellPaths`).
  const rich = {
    market,
    map: context.map,
    paths: shellPaths(categories, pages),
    newTabLabel: messages.atoms.link.newTab,
  };
  const richText = {
    ...(description === null
      ? {}
      : { [INFO_SECTION.description]: <CmsRichText data={description} context={rich} /> }),
    ...(shop.delivery?.kind === "rich"
      ? { [INFO_SECTION.delivery]: <CmsRichText data={shop.delivery.content} context={rich} /> }
      : {}),
  };
  const copy = productDetailCopy(messages);
  const locale = market.htmlLang;
  const ids = PRODUCT_DETAIL_IDS;
  const rawCard = toProductCard(product, context.hrefs);
  const card =
    rawCard !== null && reviewsDto !== null && reviewsDto.summary.count > 0
      ? (withCardRatings([rawCard], {
          [rawCard.id]: {
            average: reviewsDto.summary.average,
            count: reviewsDto.summary.count,
          },
        })[0] ?? null)
      : rawCard;

  const serverBuyBox = (
    <>
      <BuyBox
        {...content.buyBox}
        copy={copy.buyBox}
        locale={locale}
        reviewsHref={`#${ids.reviews}`}
        formId={ids.form}
        optionsId={ids.options}
        buttonId={ids.button}
        titleId={ids.title}
      />
      <MobileStickyATC
        {...content.sticky}
        copy={copy.sticky}
        locale={locale}
        watch={ids.button}
        formId={ids.form}
        optionsHref={`#${ids.options}`}
      />
    </>
  );
  // T83: the gallery as the `templates` global's layout draws it (its column, its thumbnails, and
  // whether its first picture is the one to preload).
  const galleryLayout = galleryLayoutFor(templates.productPage);
  const serverGallery = (
    <ProductGallery
      {...content.gallery}
      copy={copy.gallery}
      locale={locale}
      sizes={galleryLayout.sizes}
      thumbnails={galleryLayout.thumbnails}
      priority={galleryLayout.priority}
    />
  );

  return (
    <>
      {/* The templates global's live preview, without a chunk (T79). */}
      {draft ? <ReloadOnSave /> : null}
      <script
        type="application/ld+json"
        // A product's own texts, escaped by `jsonLdText` so they cannot close the element.
        dangerouslySetInnerHTML={{
          __html: jsonLdText(
            productJsonLd(detailWithRating, siteBase(), validUntil, reviewsSection),
          ),
        }}
      />
      <ProductDetailTemplate
        {...content}
        // D101: the `templates` global's layout, read in the static shell (T79).
        variant={templates.productPage}
        reviewsVariant={templates.reviewsSection}
        copy={copy}
        locale={locale}
        reviewsHrefFor={(n) => (n === 1 ? `${detail.href}#reviews` : `${detail.href}/reviews/${n}`)}
        prefetch={SHELL_PREFETCH}
        slots={{
          // D61: beside the server's buy box, not around it, so the default variant's price is in
          // the static HTML (the fallback) and the island takes over once the browser has the URL.
          buyBox: (
            <Suspense fallback={serverBuyBox}>
              <BuyBoxIsland
                product={detailWithRating}
                notes={content.buyBox.notes}
                maxQuantity={content.buyBox.maxQuantity}
                market={market.key}
                locale={locale}
                copy={{ buyBox: copy.buyBox, sticky: copy.sticky }}
                ids={ids}
                {...(features.compare
                  ? {
                      compare: {
                        item: {
                          id: detail.id,
                          title: detail.title,
                          href: detail.href,
                          ...(detail.media[0] === undefined ? {} : { image: detail.media[0] }),
                        },
                        copy: messages.molecules.compareToggle,
                      },
                    }
                  : {})}
                {...(features.wishlist
                  ? {
                      wishlist: {
                        item: {
                          id: detail.id,
                          title: detail.title,
                          href: detail.href,
                          ...(detail.media[0] === undefined ? {} : { image: detail.media[0] }),
                        },
                        copy: messages.molecules.wishlistToggle,
                      },
                    }
                  : {})}
                {...(stripeKey === null
                  ? {}
                  : {
                      express: {
                        publishableKey: stripeKey,
                        countries: [...context.region.countries],
                        words: {
                          title: messages.organisms.expressCheckout.title,
                          ...messages.organisms.expressCheckout.errors,
                        },
                      },
                    })}
              />
            </Suspense>
          ),
          gallery: (
            <Suspense fallback={serverGallery}>
              <GalleryIsland
                {...content.gallery}
                choice={{
                  id: detail.id,
                  options: detail.options,
                  variants: detail.variants,
                }}
                copy={copy.gallery}
                locale={locale}
                layout={galleryLayout}
              />
            </Suspense>
          ),
          richText,
          ...(sections === undefined ? {} : { sections }),
          recentlyViewed: (
            <RecentlyViewed
              market={market.key}
              current={card}
              title={headings.recentlyViewed}
              copy={copy.carousel}
              locale={locale}
              prefetch={SHELL_PREFETCH}
            />
          ),
        }}
      />
    </>
  );
}
