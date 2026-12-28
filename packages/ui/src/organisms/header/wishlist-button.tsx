// Ours (M8 T126, D164; mirrors CartButton D44). The header's wishlist link, backed by HeaderCountButton.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { cn } from "@shopblok/ui/lib/utils";
import { HeartIcon } from "lucide-react";
import { HeaderCountButton } from "./count-button";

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
  /** `"icon"` for standard header bars; `"text"` for the two-tier top bar; `"drawer"` for mobile nav. */
  layout?: "icon" | "text" | "drawer";
  className?: string;
};

const inlineBadgeClass =
  "inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-semibold text-primary-foreground tabular-nums";

const drawerRowClass =
  "flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm font-medium text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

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
  const words = known ? formatMessage(copy.wishlistItems, { count }, locale) : undefined;
  const linkClassName =
    layout === "drawer"
      ? drawerRowClass
      : layout === "text"
        ? cn(buttonVariants({ variant: "ghost" }), "relative max-w-full text-sm wrap-anywhere")
        : undefined;
  const badgeClassName =
    layout === "drawer"
      ? cn(inlineBadgeClass, "h-5 min-w-5 shrink-0 px-1.5 text-xs")
      : layout === "text"
        ? inlineBadgeClass
        : undefined;
  return (
    <HeaderCountButton
      href={href}
      count={count}
      overflow={copy.wishlistOverflow}
      label={copy.wishlist}
      words={words}
      locale={locale}
      icon={HeartIcon}
      slot="header-wishlist"
      badgeSlot="wishlist-badge"
      liveSlot="wishlist-count"
      prefetch={prefetch}
      announce={announce}
      showLabel={layout !== "icon"}
      hideIcon={layout === "drawer"}
      linkClassName={linkClassName}
      badgeClassName={badgeClassName}
      className={className}
    />
  );
}

export { WishlistButton };
export type { WishlistButtonProps };
