import { WishlistTemplate, wishlistCopy } from "@shopblok/ui/templates/wishlist";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { getShellData } from "../../../../components/shell/shell-data";
import { GuestWishlistIsland } from "../../../../components/wishlist/guest-wishlist-island";
import { addWishlistItemToCart, removeWishlistFromPage } from "../../../../lib/actions/wishlist";
import { getCurrentMarket } from "../../../../lib/current-market";
import { getMarketContext } from "../../../../lib/market-context";
import { getCustomer } from "../../../../lib/medusa/customer";
import { getCustomerWishlist } from "../../../../lib/medusa/wishlist";
import { SHELL_PREFETCH } from "../../../../lib/site";
import { resolveWishlistEntries } from "../../../../lib/wishlist-page";

// Dynamic and blocking (`instant = false`): signed-in wishlists read Medusa per request and
// guest wishlists hydrate from `localStorage` via `GuestWishlistIsland` (ADR 0004, D164).
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const [{ features }, messages] = await Promise.all([getShellData(), getMessages()]);
  if (!features.wishlist) notFound();
  return {
    title: messages.templates.wishlist.title,
    robots: { index: false, follow: false },
  };
}

export default async function WishlistPageRoute() {
  await connection();
  const [market, messages, { features, templates, url }, customer] = await Promise.all([
    getCurrentMarket(),
    getMessages(),
    getShellData(),
    getCustomer(),
  ]);
  if (!features.wishlist) notFound();

  const copy = wishlistCopy(messages);
  const continueHref = url("/store");
  const wishlistPath = new URL(url("/wishlist"), "http://localhost").pathname;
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

  const [wishlist, context] = await Promise.all([
    getCustomerWishlist(),
    getMarketContext(market.key),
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
      prefetch={SHELL_PREFETCH}
    />
  );
}
