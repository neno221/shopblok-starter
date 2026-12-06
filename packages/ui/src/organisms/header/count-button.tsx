// Ours (D44, M8 T126): Shared header link with an optional count badge and polite live region.
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import { cartBadgeText } from "@shopblok/ui/lib/cart-badge";
import { cartBadgeClassName } from "@shopblok/ui/lib/cart-badge-class";
import { cn } from "@shopblok/ui/lib/utils";
import type { LucideIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";

type LinkHref = React.ComponentProps<typeof NextLink>["href"];

type HeaderCountButtonProps = {
  href: string;
  count?: number;
  overflow: string;
  label: string;
  words?: string;
  locale: string;
  icon: LucideIcon;
  slot: string;
  badgeSlot: string;
  liveSlot: string;
  prefetch?: boolean | null;
  announce?: boolean;
  showLabel?: boolean;
  hideIcon?: boolean;
  linkClassName?: string;
  badgeClassName?: string;
  className?: string;
};

function HeaderCountButton({
  href,
  count,
  overflow,
  label,
  words,
  locale,
  icon,
  slot,
  badgeSlot,
  liveSlot,
  prefetch,
  announce,
  showLabel = false,
  hideIcon = false,
  linkClassName,
  badgeClassName,
  className,
}: HeaderCountButtonProps) {
  const badge = cartBadgeText(count, locale, overflow);
  return (
    <>
      <NextLink
        data-slot={slot}
        href={href as LinkHref}
        prefetch={prefetch}
        className={cn(
          linkClassName ?? [buttonVariants({ variant: "ghost", size: "icon" }), "relative"],
          className,
        )}
      >
        {hideIcon ? null : <Icon icon={icon} />}
        {showLabel ? (
          <span className={hideIcon ? "min-w-0 wrap-anywhere" : undefined}>{label}</span>
        ) : (
          <span className="sr-only">{label}</span>
        )}
        {words === undefined ? null : <span className="sr-only"> {words}</span>}
        {badge === undefined ? null : (
          <span
            data-slot={badgeSlot}
            aria-hidden="true"
            className={badgeClassName ?? cartBadgeClassName}
          >
            {badge}
          </span>
        )}
      </NextLink>
      {/* There from the first render, empty, so a screen reader knows the region before it speaks. */}
      <span data-slot={liveSlot} aria-live="polite" aria-atomic="true" className="sr-only">
        {announce === true && words !== undefined ? `${label} ${words}` : null}
      </span>
    </>
  );
}

export { HeaderCountButton };
export type { HeaderCountButtonProps };
