import { AccountTemplate } from "@shopblok/ui/templates/account";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getShellData } from "../../../../../components/shell/shell-data";
import {
  accountErrorsOf,
  accountMetadata,
  accountPageContext,
  accountProps,
  SignInFirst,
} from "../../../../../lib/account-page";
import { addWishlistItemToCart, removeWishlistFromPage } from "../../../../../lib/actions/wishlist";
import { param } from "../../../../../lib/auth-page";
import { readFlash } from "../../../../../lib/flash";
import { getCustomerWishlist } from "../../../../../lib/medusa/wishlist";
import { resolveWishlistEntries } from "../../../../../lib/wishlist-page";

// D164 (M8 T126): The customer's wishlist inside their account. Dynamic and blocking; `noindex`;
// returns 404 when `site-settings.features.wishlist` is off (D167).
export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const { features } = await getShellData();
  if (!features.wishlist) notFound();
  return accountMetadata((account) => account.wishlist.title);
}

export default async function AccountWishlistPage({ searchParams }: Props) {
  const [query, page, shell] = await Promise.all([
    searchParams,
    accountPageContext(),
    getShellData(),
  ]);
  if (!shell.features.wishlist) notFound();

  const { customer, context, market, messages } = page;
  if (customer === null) return <SignInFirst page={page} path="/account/wishlist" />;

  const [{ signOut, ...common }, wishlist, flash] = await Promise.all([
    accountProps(page, "wishlist"),
    getCustomerWishlist(),
    readFlash(context.url("/account/wishlist"), param(query.f)),
  ]);
  const items =
    wishlist === null ? [] : await resolveWishlistEntries(wishlist.items, context, messages);

  return (
    <AccountTemplate
      {...common}
      screen={{
        kind: "wishlist",
        variant: shell.templates.wishlist,
        items,
        continueHref: context.url("/store"),
      }}
      actions={{
        signOut,
        removeWishlistItem: removeWishlistFromPage.bind(null, market.key, "/account/wishlist"),
        addWishlistToCart: addWishlistItemToCart.bind(null, market.key, "/account/wishlist"),
      }}
      errors={accountErrorsOf(flash)}
    />
  );
}
