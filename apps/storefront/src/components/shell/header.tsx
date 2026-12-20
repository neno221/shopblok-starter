import type { Messages } from "@shopblok/i18n";
import { HeaderCentered } from "@shopblok/ui/organisms/header/centered";
import { HeaderClassic } from "@shopblok/ui/organisms/header/classic";
import { HeaderMegaMenu } from "@shopblok/ui/organisms/header/mega-menu";
import { HeaderMinimal } from "@shopblok/ui/organisms/header/minimal";
import type { HeaderProps } from "@shopblok/ui/organisms/header/parts";
import { HeaderTransparent } from "@shopblok/ui/organisms/header/transparent";
import { HeaderTwoTier } from "@shopblok/ui/organisms/header/two-tier";
import { WishlistButton } from "@shopblok/ui/organisms/header/wishlist-button";
import { getMessages } from "next-intl/server";
import type { ReactElement } from "react";
import { SHELL_PREFETCH, type HeaderVariant } from "../../lib/site";
import { CartIsland } from "../../lib/visitor/cart-island";
import { CartIslandParts } from "./cart-island-parts";
import { SearchOverlayIsland } from "./search-overlay-island";
import { ShellLogo } from "./logo";
import { getShellData } from "./shell-data";
import { WishlistButtonIsland } from "./wishlist-button-island";

// The shop's header (D66): the `header` global's design, announcement, navigation (Medusa's category
// tree unless an editor built one), utilities and logo (T61, D78; `site.ts`'s until the global is
// saved), the market switcher, and the visitor's parts as islands in its slots (D44): the cart
// button, which draws the count once the visitor store has it and opens the cart drawer and the
// quick cart (T52) as the `templates` global says (T79, D101), and the search overlay. The menu's
// panels stay unmounted (T35's item 8): their links are in the footer.
//
// T80 (D103): the transparent header is drawn with `solid="auto"`. The layout cannot know the page
// under it, so the page tells it nothing: the CSS rule in `@shopblok/ui/globals.css` lays it over a
// page whose `<main>` opens with a section that has a picture behind its words
// (`data-under-header`, the `overlay` hero) and draws it solid, taking its row's height, on every
// other page, before any script runs.

const HEADERS: Record<HeaderVariant, (props: HeaderProps) => ReactElement> = {
  classic: HeaderClassic,
  centered: HeaderCentered,
  "two-tier": HeaderTwoTier,
  "mega-menu": HeaderMegaMenu,
  minimal: HeaderMinimal,
  transparent: (props) => <HeaderTransparent {...props} solid="auto" />,
};

export async function SiteHeader() {
  const [{ market, url, choice, header, settings, templates, features }, messages] =
    await Promise.all([getShellData(), getMessages() as Promise<Messages>]);
  const Header = HEADERS[header.design];
  const cartHref = url("/cart");
  const wishlistHref = url("/wishlist");
  const showWishlist = features.wishlist && header.utilities.wishlist;
  const switcher = header.utilities.marketSwitcher ? choice : undefined;
  const wishlistCopy = {
    wishlist: messages.organisms.header.wishlist,
    wishlistItems: messages.organisms.header.wishlistItems,
    wishlistOverflow: messages.organisms.header.wishlistOverflow,
  };
  const desktopWishlistProps = {
    href: wishlistHref,
    copy: wishlistCopy,
    locale: market.htmlLang,
    prefetch: SHELL_PREFETCH,
    layout: header.design === "two-tier" ? ("text" as const) : ("icon" as const),
    className: header.design === "two-tier" ? "hover:bg-background" : "hidden lg:inline-flex",
  };
  const drawerWishlistProps = {
    href: wishlistHref,
    copy: wishlistCopy,
    locale: market.htmlLang,
    prefetch: SHELL_PREFETCH,
    layout: "drawer" as const,
  };
  return (
    <Header
      storeName={settings.storeName}
      homeHref={url("/")}
      cartHref={cartHref}
      navigation={header.navigation}
      utilities={{
        ...(header.utilities.search ? { search: url("/search") } : {}),
        ...(header.utilities.account ? { account: url("/account") } : {}),
        ...(showWishlist ? { wishlist: wishlistHref } : {}),
        marketSwitcher: switcher !== undefined,
      }}
      {...(showWishlist
        ? {
            ...(header.design === "minimal"
              ? {}
              : {
                  wishlist: (
                    <WishlistButtonIsland {...desktopWishlistProps}>
                      <WishlistButton {...desktopWishlistProps} />
                    </WishlistButtonIsland>
                  ),
                }),
            drawerWishlist: (
              <WishlistButtonIsland {...drawerWishlistProps}>
                <WishlistButton {...drawerWishlistProps} />
              </WishlistButtonIsland>
            ),
          }
        : {})}
      {...(switcher === undefined ? {} : { market: switcher })}
      {...(header.announcement === undefined ? {} : { announcement: header.announcement })}
      sticky={header.sticky}
      {...(header.logo === undefined ? {} : { logo: <ShellLogo image={header.logo} /> })}
      copy={messages.organisms}
      marketSwitcherCopy={messages.molecules.marketSwitcher}
      locale={market.htmlLang}
      prefetch={SHELL_PREFETCH}
      cart={
        <>
          <CartIslandParts />
          <CartIsland
            market={market.key}
            miniCart={templates.miniCart}
            quickCart={templates.quickCart}
            href={cartHref}
            copy={messages.organisms.header}
            locale={market.htmlLang}
            prefetch={SHELL_PREFETCH}
          />
        </>
      }
      {...(header.utilities.search
        ? {
            search: (
              <SearchOverlayIsland
                market={market.key}
                action={url("/search")}
                copy={messages.organisms.searchOverlay}
                priceCopy={messages.molecules.priceBlock}
                locale={market.htmlLang}
                prefetch={SHELL_PREFETCH}
                wide={header.design === "mega-menu"}
              />
            ),
          }
        : {})}
    />
  );
}
