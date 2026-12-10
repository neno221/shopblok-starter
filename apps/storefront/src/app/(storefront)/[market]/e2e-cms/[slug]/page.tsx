import { draftMode, headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { RefreshOnSave } from "../../../../../components/cms/refresh-on-save";
import { RenderBlocks } from "../../../../../components/cms/render-blocks";
import { getShellData } from "../../../../../components/shell/shell-data";
import { readPageBySlug } from "../../../../../lib/cms/pages";
import { commerceContext, reviewsContext } from "../../../../../lib/cms/resolve/market";
import { postsContext } from "../../../../../lib/cms/resolve/posts";
import { getCurrentMarket } from "../../../../../lib/current-market";
import { isE2eRequestAuthorized } from "../../../../../lib/e2e/auth";
import { getMarketContext } from "../../../../../lib/market-context";
import { siteOrigin } from "../../../../../lib/site-origin";

// Test-only (404 unless E2E_TEST_ROUTES=true; T59): a CMS page read the way the shop's pages read
// one (D73), for `cms-preview.spec.ts` until T65's `[...slug]` route takes over. Draft Mode is read
// outside the cached read and passed in; the live-preview island renders only in Draft Mode.
// Dynamic and blocking (`instant = false`, as the cart page): the gate is read per request. The
// commerce blocks (T64) are resolved with the market's catalog: its region's prices, its language;
// the editorial lists (T66) with the journal's posts.

export const instant = false;
export default async function E2eCmsPage({ params }: PageProps<"/[market]/e2e-cms/[slug]">) {
  await connection();
  if (!isE2eRequestAuthorized(await headers())) notFound();
  const [{ slug }, market, { isEnabled: draft }, messages] = await Promise.all([
    params,
    getCurrentMarket(),
    draftMode(),
    getMessages(),
  ]);
  const [page, context, shell] = await Promise.all([
    readPageBySlug({ market, draft }, slug),
    getMarketContext(market.key),
    getShellData(),
  ]);
  if (page === null || context === null) notFound();
  const commerce = await commerceContext(context, messages);
  const reviews = shell.features.reviews
    ? reviewsContext(context, messages, shell.reviewsPolicy)
    : undefined;
  return (
    <main id="main" className="py-12">
      <div className="mx-auto max-w-3xl px-4">
        <h1 data-testid="cms-title" className="text-3xl">
          {page.title}
        </h1>
        <p data-testid="cms-draft">{draft ? "draft" : "published"}</p>
      </div>
      <RenderBlocks
        blocks={page.layout}
        context={{
          market,
          map: context.map,
          commerce,
          ...(reviews === undefined ? {} : { reviews }),
          posts: postsContext({ market, draft }, messages),
          // T81: the `tabs` collections' other tabs are read from the published page.
          ...(draft ? {} : { document: { kind: "page" as const, id: page.id } }),
        }}
        messages={messages}
      />
      {/* `siteOrigin()`, Payload's `serverURL`: the island ignores a message from any other origin. */}
      {draft ? <RefreshOnSave serverURL={siteOrigin()} /> : null}
    </main>
  );
}
