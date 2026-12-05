import { compareCopy, CompareTemplate } from "@shopblok/ui/templates/compare";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { CompareRemoveSync } from "../../../../components/compare/compare-remove-sync";
import { getShellData } from "../../../../components/shell/shell-data";
import { addPickFromCart } from "../../../../lib/actions/checkout";
import { readComparePage } from "../../../../lib/compare";
import { getCurrentMarket } from "../../../../lib/current-market";
import { getMarketContext } from "../../../../lib/market-context";
import { SHELL_PREFETCH } from "../../../../lib/site";

// Dynamic and blocking (`instant = false`, no `Suspense`, like `/search`): the comparison table
// renders directly in the HTML so no-JS browsers get the full page from its URL.
export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const [{ features }, messages] = await Promise.all([getShellData(), getMessages()]);
  if (!features.compare) notFound();
  return {
    title: messages.templates.compare.title,
    robots: { index: false, follow: true },
  };
}

export default async function ComparePage({ searchParams }: Props) {
  await connection();
  const [raw, market, messages, { features, url, draft }] = await Promise.all([
    searchParams,
    getCurrentMarket(),
    getMessages(),
    getShellData(),
  ]);
  if (!features.compare) notFound();

  const context = await getMarketContext(market.key);
  const page =
    context === null
      ? {
          title: messages.templates.compare.title,
          products: [],
          rows: [],
          storeHref: url("/store"),
        }
      : await readComparePage(context, messages, raw.ids, {
          reviewsEnabled: features.reviews,
          draft,
        });

  return (
    <>
      <CompareRemoveSync market={market.key} />
      <CompareTemplate
        {...page}
        copy={compareCopy(messages)}
        locale={market.htmlLang}
        addToCartAction={addPickFromCart.bind(null, market.key)}
        prefetch={SHELL_PREFETCH}
      />
    </>
  );
}
