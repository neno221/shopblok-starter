import { formatMessage } from "@shopblok/i18n";
import type { ReviewDraft, WriteReviewScreen } from "@shopblok/registry/contracts";
import { WriteReviewTemplate, writeReviewCopy } from "@shopblok/ui/templates/write-review";
import type { Metadata } from "next";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { challengeFor } from "../../../../../../components/security/challenge";
import { getShellData } from "../../../../../../components/shell/shell-data";
import { deleteReviewForm, submitReviewForm } from "../../../../../../lib/actions/reviews";
import { reviewErrorsOf } from "../../../../../../lib/actions/reviews-handlers";
import { param } from "../../../../../../lib/auth-page";
import { getCurrentMarket } from "../../../../../../lib/current-market";
import { readFlash, type Flash } from "../../../../../../lib/flash";
import { getMarketContext } from "../../../../../../lib/market-context";
import { getCustomer } from "../../../../../../lib/medusa/customer";
import { getOwnReview } from "../../../../../../lib/medusa/reviews";
import { readMarketProduct } from "../../../../../../lib/product-read";
import { withSeo } from "../../../../../../lib/seo/meta";
import { SHELL_PREFETCH } from "../../../../../../lib/site";
import { toOwnReview } from "../../../../../../lib/view-models/reviews";

// M8 D158, D162, D167 (T124): customer review submission page (`/{m}/products/{handle}/review`).
// Dynamic per-visitor (`connection()` before Medusa reads; no `ensureStatic`) and `noindex`.

export const instant = false;

type Params = { market: string; handle: string };
type Props = {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function valuesFromFlash(flash: Flash | null): ReviewDraft | undefined {
  if (flash?.values === undefined) return undefined;
  const rawRating = Number(flash.values.rating);
  const rating =
    Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : undefined;
  const title = flash.values.title;
  const body = flash.values.body;
  return {
    ...(rating === undefined ? {} : { rating }),
    ...(title === undefined ? {} : { title }),
    ...(body === undefined ? {} : { body }),
  };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  await connection();
  const [{ handle }, market, { isEnabled: draft }] = await Promise.all([
    params,
    getCurrentMarket(),
    draftMode(),
  ]);
  const [context, messages, shell] = await Promise.all([
    getMarketContext(market.key),
    getMessages(),
    getShellData(),
  ]);
  if (context === null || !shell.features.reviews) notFound();
  const read = await readMarketProduct(context, messages, handle, {
    draft,
    from: "write review page",
  });
  if (read === null) notFound();
  return withSeo(
    {
      title: formatMessage(
        messages.templates.writeReview.pageTitle,
        { title: read.detail.title },
        context.market.htmlLang,
      ),
      robots: { index: false, follow: false },
    },
    undefined,
    shell.settings.seo,
  );
}

export default async function WriteReviewPage({ params, searchParams }: Props) {
  await connection();
  const [{ handle }, query, market, { isEnabled: draft }] = await Promise.all([
    params,
    searchParams,
    getCurrentMarket(),
    draftMode(),
  ]);
  const [context, messages, shell] = await Promise.all([
    getMarketContext(market.key),
    getMessages(),
    getShellData(),
  ]);
  if (context === null || !shell.features.reviews) notFound();
  const read = await readMarketProduct(context, messages, handle, {
    draft,
    from: "write review page",
  });
  if (read === null) notFound();

  const { product, detail } = read;
  const reviewPath = context.url(`/products/${encodeURIComponent(detail.handle)}/review`);
  const flashKey = param(query.f);
  const [flash, customer] = await Promise.all([readFlash(reviewPath, flashKey), getCustomer()]);

  let screen: WriteReviewScreen;
  if (customer === null) {
    screen = {
      kind: "signed-out",
      loginHref: context.url(`/login?next=${encodeURIComponent(reviewPath)}`),
    };
  } else {
    const own = await getOwnReview(product.id);
    if (own === null) {
      screen = {
        kind: "signed-out",
        loginHref: context.url(`/login?next=${encodeURIComponent(reviewPath)}`),
      };
    } else if (
      flash === null &&
      param(query.sent) === "1" &&
      own.review !== null &&
      own.review.status === "pending"
    ) {
      screen = { kind: "thanks" };
    } else if (own.review !== null) {
      screen = { kind: "own-review", review: toOwnReview(own.review) };
    } else if (!own.bought) {
      screen = {
        kind: "not-bought",
        ordersHref: context.url("/account/orders"),
        lookupHref: context.url("/order/lookup"),
      };
    } else {
      const values = valuesFromFlash(flash);
      screen = {
        kind: "form",
        ...(values === undefined ? {} : { values }),
        ...(shell.reviewsPolicy === undefined ? {} : { policy: shell.reviewsPolicy }),
      };
    }
  }

  const productStub = {
    id: detail.id,
    title: detail.title,
    handle: detail.handle,
    href: detail.href,
    ...(detail.media[0] === undefined ? {} : { image: detail.media[0] }),
  };

  return (
    <WriteReviewTemplate
      key={flash === null ? undefined : flashKey}
      product={productStub}
      screen={screen}
      copy={writeReviewCopy(messages)}
      locale={context.market.htmlLang}
      action={submitReviewForm.bind(null, market.key, detail.handle)}
      deleteAction={deleteReviewForm.bind(null, market.key, detail.handle)}
      errors={reviewErrorsOf(flash)}
      deleted={flash === null && param(query.deleted) === "1"}
      challenge={challengeFor(
        context.market.htmlLang,
        messages.organisms.reviewForm.noScript,
        messages.molecules.turnstile,
      )}
      prefetch={SHELL_PREFETCH}
    />
  );
}
