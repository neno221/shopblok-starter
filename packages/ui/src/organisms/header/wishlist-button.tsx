// Ours (M8 T126, D164; mirrors CartButton D44). The header's wishlist link: a 44 px link to
// `/wishlist` with a heart icon and a badge with the number of saved products. Without `count` it
// draws the server's placeholder (no badge and no count in the link's name, matching IconLink /
// TextLink). Uses `@shopblok/i18n/format` only so the four catalogs stay out of the first-load
// bundle.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import { cartBadgeText } from "@shopblok/ui/lib/cart-badge";
import { cartBadgeClassName } from "@shopblok/ui/lib/cart-badge-class";
import { cn } from "@shopblok/ui/lib/utils";
import { HeartIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";

type WishlistButtonProps = {
  /** The wishlist page. */
  href: string;
  /** The number of saved products once the browser knows it. */
  count?: number;
  /** The wording, from the catalog's `organisms.header`. */
  copy: Pick<Messages["organisms"]["header"], "wishlist" | "wishlistItems" | "wishlistOverflow">;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  prefetch?: boolean | null;
  /** Announces the new count in the polite live region when it changes after load. */
  announce?: boolean;
  /** `"icon"` for standard header bars; `"text"` for the two-tier top bar. */
  layout?: "icon" | "text";
  className?: string;
};

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function WishlistButton({
  href,
  count,
  copy,
  locale,
  prefetch,
  announce,
  layout = "icon",
  className,
}: WishlistButtonProps) {
  const known = count !== undefined && Number.isInteger(count) && count >= 0;
  const badge = cartBadgeText(count, locale, copy.wishlistOverflow);
  const words = known ? formatMessage(copy.wishlistItems, { count }, locale) : undefined;
  return (
    <>
      <NextLink
        data-slot="header-wishlist"
        href={href as LinkHref}
        prefetch={prefetch}
        className={cn(
          layout === "text"
            ? [buttonVariants({ variant: "ghost" }), "relative max-w-full text-sm wrap-anywhere"]
            : [buttonVariants({ variant: "ghost", size: "icon" }), "relative"],
          className,
        )}
      >
        <Icon icon={HeartIcon} />
        {layout === "text" ? (
          <>
            {copy.wishlist}
            {words === undefined ? null : <span className="sr-only"> {words}</span>}
            {badge === undefined ? null : (
              <span
                data-slot="wishlist-badge"
                aria-hidden="true"
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-semibold text-primary-foreground tabular-nums"
              >
                {badge}
              </span>
            )}
          </>
        ) : (
          <>
            <span className="sr-only">{copy.wishlist}</span>
            {words === undefined ? null : <span className="sr-only"> {words}</span>}
            {badge === undefined ? null : (
              <span data-slot="wishlist-badge" aria-hidden="true" className={cartBadgeClassName}>
                {badge}
              </span>
            )}
          </>
        )}
      </NextLink>
      <span data-slot="wishlist-count" aria-live="polite" aria-atomic="true" className="sr-only">
        {announce === true && words !== undefined ? `${copy.wishlist} ${words}` : null}
      </span>
    </>
  );
}

export { WishlistButton };
export type { WishlistButtonProps };
