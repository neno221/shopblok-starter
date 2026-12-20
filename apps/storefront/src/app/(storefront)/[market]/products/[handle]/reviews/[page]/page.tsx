import { formatMessage, type Messages } from "@shopblok/i18n";
import { Link } from "@shopblok/ui/atoms/link";
import { Breadcrumbs } from "@shopblok/ui/molecules/breadcrumbs";
import { ReviewsSection } from "@shopblok/ui/organisms/reviews-section";
import { PRODUCT_DETAIL_IDS, productDetailCopy } from "@shopblok/ui/templates/product-detail";
import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { getMessages } from "next-intl/server";
import type * as React from "react";
import { cache } from "react";
import { ReloadOnSave } from "../../../../../../../components/cms/reload-on-save";
import { getShellData, type ShellData } from "../../../../../../../components/shell/shell-data";
import { getCurrentMarket } from "../../../../../../../lib/current-market";
import { getMarketContext, type MarketContext } from "../../../../../../../lib/market-context";
import { hreflangAlternates } from "../../../../../../../lib/markets/hreflang";
import {
  getProductReviews,
  REVIEWS_PAGE_SIZE,
  type ProductReviewsDto,
} from "../../../../../../../lib/medusa/reviews";
import { PLACEHOLDER_HANDLE } from "../../../../../../../lib/prerender";
import { readMarketProduct, type MarketProduct } from "../../../../../../../lib/product-read";
import { withSeo } from "../../../../../../../lib/seo/meta";
import { metaDescription, shareableImage, siteBase } from "../../../../../../../lib/seo/product";
import { SHELL_PREFETCH } from "../../../../../../../lib/site";
import { toReviewsSection } from "../../../../../../../lib/view-models/reviews";

// D159 (T122): later pages of a product's approved reviews (`/products/{handle}/reviews/2`), in
// the static shell so crawlers and visitors without scripts can follow the pager while keeping the
// product page itself static (ADR 0004). Page 1 lives on the product page, so `/reviews/1` and any
// page past the last are 404s; `features.reviews` off is a 404 too (D167).

export const ensureStatic = "navigation";
export const instant = false;

type Params = { market: string; handle: string; page: string };
type Props = { params: Promise<Params> };
type LinkHref = React.ComponentProps<typeof Link>["href"];

/** Cache Components refuse an empty list: the placeholder stands for pages rendered on demand. */
export async function generateStaticParams(): Promise<{ handle: string; page: string }[]> {
  return [{ handle: PLACEHOLDER_HANDLE, page: "1" }];
}

function parseLaterPage(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page >= 2 ? page : null;
}

type ReviewsPageData = MarketProduct & {
  context: MarketContext;
  messages: Messages;
  shell: ShellData;
  dto: ProductReviewsDto;
  pageNum: number;
  draft: boolean;
};

const readReviewsPage = cache(
  async (handle: string, rawPage: string): Promise<ReviewsPageData | null> => {
    if (handle === "" || handle === PLACEHOLDER_HANDLE) return null;
    const pageNum = parseLaterPage(rawPage);
    if (pageNum === null) return null;
    const [market, { isEnabled: draft }] = await Promise.all([getCurrentMarket(), draftMode()]);
    const [context, messages, shell] = await Promise.all([
      getMarketContext(market.key),
      getMessages(),
      getShellData(),
    ]);
    if (context === null || !shell.features.reviews) return null;
    const read = await readMarketProduct(context, messages, handle, {
      draft,
      from: "product reviews page",
    });
    if (read === null) return null;
    const dto = await getProductReviews(read.product.id, read.detail.handle, pageNum);
    const pageCount = Math.max(1, Math.ceil(dto.summary.count / REVIEWS_PAGE_SIZE));
    if (pageNum > pageCount) return null;
    return { ...read, context, messages, shell, dto, pageNum, draft };
  },
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, page } = await params;
  const data = await readReviewsPage(handle, page);
  if (data === null) notFound();
  const { context, messages, shell, detail, pageNum } = data;
  const title = formatMessage(
    messages.templates.productDetail.reviewsPageTitle,
    { title: detail.title, page: pageNum },
    context.market.htmlLang,
  );
  const path = `/products/${encodeURIComponent(detail.handle)}/reviews/${pageNum}`;
  const canonical = `${detail.href}/reviews/${pageNum}`;
  const description = metaDescription(detail.description);
  const [first] = detail.media;
  const image = first === undefined ? undefined : shareableImage(first.src, siteBase());

  return withSeo(
    {
      title,
      ...(description === "" ? {} : { description }),
      robots: { index: false, follow: true },
      alternates: {
        canonical,
        languages: hreflangAlternates(path, context.map),
      },
      openGraph: {
        type: "website",
        title,
        url: canonical,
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
    undefined,
    shell.settings.seo,
  );
}

export default async function ProductReviewsPage({ params }: Props) {
  const { handle, page } = await params;
  const data = await readReviewsPage(handle, page);
  if (data === null) notFound();
  const { context, messages, shell, detail, dto, pageNum, draft } = data;
  const copy = productDetailCopy(messages);
  const section = toReviewsSection(dto, pageNum, {
    writeHref: context.url(`/products/${encodeURIComponent(detail.handle)}/review`),
    ...(shell.reviewsPolicy === undefined ? {} : { policy: shell.reviewsPolicy }),
  });

  return (
    <>
      {draft ? <ReloadOnSave /> : null}
      <main
        id="main"
        tabIndex={-1}
        data-slot="product-reviews-page"
        className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-8 px-4 py-6 focus:outline-none md:gap-10 md:px-6 md:py-8 lg:px-8"
      >
        <Breadcrumbs
          trail={[...detail.breadcrumbs, { label: detail.title, href: detail.href }]}
          current={messages.organisms.reviewsSection.title}
          copy={copy.breadcrumbs}
        />
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-4">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-anywhere md:text-3xl">
            {detail.title}
          </h1>
          <Link
            href={detail.href as LinkHref}
            prefetch={SHELL_PREFETCH}
            variant="standalone"
            className="text-sm"
          >
            {messages.templates.productDetail.backToProduct}
          </Link>
        </div>
        <ReviewsSection
          {...section}
          variant={shell.templates.reviewsSection}
          id={PRODUCT_DETAIL_IDS.reviews}
          headingLevel={2}
          copy={copy.reviews}
          locale={context.market.htmlLang}
          hrefFor={(n) => (n === 1 ? `${detail.href}#reviews` : `${detail.href}/reviews/${n}`)}
          prefetch={SHELL_PREFETCH}
        />
      </main>
    </>
  );
}
