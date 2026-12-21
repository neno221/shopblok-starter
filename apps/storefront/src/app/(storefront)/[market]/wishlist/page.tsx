import { WishlistTemplate, wishlistCopy } from "@shopblok/ui/templates/wishlist";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { getShellData } from "../../../../components/shell/shell-data";
import { GuestWishlistIsland } from "../../../../components/wishlist/guest-wishlist-island";
import { accountErrorsOf } from "../../../../lib/account-page";
import { addWishlistItemToCart, removeWishlistFromPage } from "../../../../lib/actions/wishlist";
import { param } from "../../../../lib/auth-page";
import { getCurrentMarket } from "../../../../lib/current-market";
import { readFlash } from "../../../../lib/flash";
import { getMarketContext } from "../../../../lib/market-context";
import { getCustomer } from "../../../../lib/medusa/customer";
import { getCustomerWishlist } from "../../../../lib/medusa/wishlist";
import { SHELL_PREFETCH } from "../../../../lib/site";
import { resolveWishlistEntries } from "../../../../lib/wishlist-page";
import { pathInHost } from "../../../../lib/safe-redirect";

// Dynamic and blocking (`instant = false`): signed-in wishlists read Medusa per request and
// guest wishlists hydrate from `localStorage` via `GuestWishlistIsland` (ADR 0004, D164).
export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const [{ features }, messages] = await Promise.all([getShellData(), getMessages()]);
  if (!features.wishlist) notFound();
  return {
    title: messages.templates.wishlist.title,
    robots: { index: false, follow: false },
  };
}

export default async function WishlistPageRoute({ searchParams }: Props) {
  await connection();
  const [query, market, messages, { features, templates, url }, customer] = await Promise.all([
    searchParams,
    getCurrentMarket(),
    getMessages(),
    getShellData(),
    getCustomer(),
  ]);
  if (!features.wishlist) notFound();

  const copy = wishlistCopy(messages);
  const continueHref = url("/store");
  const wishlistPath = pathInHost(url("/wishlist"));
  const loginHref = `${url("/login")}?next=${encodeURIComponent(wishlistPath)}`;

  if (customer === null) {
    return (
      <WishlistTemplate
        variant={templates.wishlist}
        items={[]}
        continueHref={continueHref}
        loginHref={loginHref}
        mode="guest"
        copy={copy}
        locale={market.htmlLang}
        prefetch={SHELL_PREFETCH}
        slots={{
          body: (
            <GuestWishlistIsland
              market={market.key}
              initialVariant={templates.wishlist}
              continueHref={continueHref}
              loginHref={loginHref}
              copy={copy}
              locale={market.htmlLang}
              prefetch={SHELL_PREFETCH}
            />
          ),
        }}
      />
    );
  }

  const [wishlist, context, flash] = await Promise.all([
    getCustomerWishlist(),
    getMarketContext(market.key),
    readFlash(url("/wishlist"), param(query.f)),
  ]);
  const items =
    wishlist === null || context === null
      ? []
      : await resolveWishlistEntries(wishlist.items, context, messages);

  return (
    <WishlistTemplate
      variant={templates.wishlist}
      items={items}
      continueHref={continueHref}
      loginHref={loginHref}
      mode="customer"
      copy={copy}
      locale={market.htmlLang}
      addToCartAction={addWishlistItemToCart.bind(null, market.key, "/wishlist")}
      removeAction={removeWishlistFromPage.bind(null, market.key, "/wishlist")}
      errors={accountErrorsOf(flash)}
      prefetch={SHELL_PREFETCH}
    />
  );
}
