// Ours (T39, SETUP.md "Cart, checkout and account organisms (T39)"; SPEC §8.4, D45, D49). CartDrawer's
// client part: the cart button and the sheet it opens from the reading end (the sheet primitive, Base
// UI's Dialog: modal, focus trapped, Escape closes and puts focus back on the button).
// A client component because the open sheet is state. It takes everything made, as FilterDrawerClient does
// (D49): the words the server formatted ("3 items") and the body and the summary as nodes the server
// rendered, so this file imports no formatter, no catalog and no contract.
// - The sheet is three boxes in a column: the header (the title, the count beside it and the close
//   button, first in the order, so focus starts on the close button), the body that scrolls between
//   the header and the foot, and the foot that stays in view with the summary, the note, "Checkout"
//   and "View cart". An empty cart has no foot: its body says so and links on. The body is
//   `relative`: the lines' absolutely positioned parts (visually hidden labels, the number field's
//   hidden input) would otherwise take the fixed sheet as their containing block and stretch it.
// - The links close the sheet, the body's as the foot's: the page they open is another route of the
//   same layout, where a sheet left open would cover it.
// - The button is 44 px: the bag, and a badge with the count for the eye (hidden from assistive
//   technology); its name is "Cart" and the server's words after it ("Cart, 3 items"), as the
//   header's CartButton names itself.
// - The sheet is 90 % of the window up to 28 rem, wide enough for a line's picture beside its words.
//   Nothing slides under reduced motion. A sheet drawn open at first render (`defaultOpen`, the
//   design system's states) takes no focus until a reader opens it again.
// - T85: it draws both members of `mini-cart` (`variant`, on the button and the sheet): the
//   `drawer-picks` member's picks are part of the body the server rendered.
"use client";

import type { VariantOf } from "@shopblok/registry/contracts";
import { buttonVariants, Button } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import { cartBadgeClassName } from "@shopblok/ui/lib/cart-badge-class";
import { isPlainClick } from "@shopblok/ui/lib/plain-click";
import { takesFocusWhenOpenedByAReader } from "@shopblok/ui/lib/reader-focus";
import { cn } from "@shopblok/ui/lib/utils";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@shopblok/ui/primitives/sheet";
import { ShoppingBagIcon, XIcon } from "lucide-react";
import NextLink from "next/link";
import { useState, type MouseEvent, type ReactNode } from "react";

type CartDrawerClientProps = {
  /** The mini cart's member (D99) it draws for: its trigger and its sheet say so. */
  variant?: VariantOf<"mini-cart">;
  copy: {
    /** The button's name. */
    open: string;
    /** What the cart holds, after the name: "3 items". */
    items: string;
    title: string;
    /** Beside the title: "3 items". */
    count: string;
    close: string;
    note: string;
    checkout: string;
    viewCart: string;
  };
  /** The badge's digits; none for an empty cart. */
  badge?: string;
  /** The lines, the free-shipping bar and the promotion field, or the empty state. */
  body: ReactNode;
  /** The summary's rows; none for an empty cart, which has no foot. */
  summary?: ReactNode;
  cartHref: string;
  checkoutHref: string;
  prefetch?: boolean | null;
  defaultOpen?: boolean;
  /** Controlled: M3's header island opens it when the cart button is clicked. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  modal?: boolean;
  triggerClassName?: string;
  popupClassName?: string;
};

// `next/link` takes whatever an app with typed routes narrows its `href` to; these are strings the
// app built.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

function CartDrawerClient({
  variant = "drawer",
  copy,
  badge,
  body,
  summary,
  cartHref,
  checkoutHref,
  prefetch,
  defaultOpen,
  open: openProp,
  onOpenChange,
  modal,
  triggerClassName,
  popupClassName,
}: CartDrawerClientProps) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen === true);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  /** A link followed in this tab closes the drawer; one opened in a new tab leaves it. */
  const close = (event: MouseEvent) => {
    if (isPlainClick(event)) setOpen(false);
  };
  return (
    <Sheet open={open} onOpenChange={setOpen} modal={modal ?? true}>
      <SheetTrigger
        data-slot="cart-drawer-trigger"
        data-variant={variant}
        render={<Button variant="ghost" size="icon" className={cn("relative", triggerClassName)} />}
      >
        <Icon icon={ShoppingBagIcon} />
        <span className="sr-only">
          {copy.open}, {copy.items}
        </span>
        {badge === undefined ? null : (
          <span data-slot="cart-drawer-badge" aria-hidden="true" className={cartBadgeClassName}>
            {badge}
          </span>
        )}
      </SheetTrigger>
      <SheetContent
        side="inline-end"
        inset
        showCloseButton={false}
        data-slot="cart-drawer"
        data-variant={variant}
        initialFocus={defaultOpen === true ? takesFocusWhenOpenedByAReader : undefined}
        className={cn(
          "gap-0 overflow-hidden bg-card p-0 motion-reduce:transition-none data-[side=inline-end]:w-[calc(100%-2rem)] data-[side=inline-end]:sm:max-w-md",
          popupClassName,
        )}
      >
        <div
          data-slot="cart-drawer-header"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card py-2.5 ps-4 pe-2.5"
        >
          <SheetTitle className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-base font-semibold tracking-tight wrap-anywhere">
            <span>{copy.title}</span>
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {copy.count}
            </span>
          </SheetTitle>
          <SheetClose
            data-slot="cart-drawer-close"
            render={<Button variant="ghost" size="icon-sm" className="shrink-0" />}
          >
            <Icon icon={XIcon} />
            <span className="sr-only">{copy.close}</span>
          </SheetClose>
        </div>
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- catches clicks bubbling from the body's links, which Enter fires too */}
        <div
          data-slot="cart-drawer-body"
          // The lines and picks are server-rendered nodes, so their links are caught here (H29).
          onClick={(event) => {
            if ((event.target as Element).closest("a[href]")) close(event);
          }}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-card px-4"
        >
          {body}
        </div>
        {summary === undefined ? null : (
          <div
            data-slot="cart-drawer-foot"
            className="flex shrink-0 flex-col gap-3 border-t border-border bg-muted/50 p-4"
          >
            {summary}
            <p className="text-xs text-muted-foreground wrap-break-word">{copy.note}</p>
            <div className="flex flex-wrap gap-2">
              <NextLink
                href={cartHref as LinkHref}
                prefetch={prefetch}
                data-slot="cart-drawer-view"
                onClick={close}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "max-w-full min-w-0 flex-1 basis-32",
                )}
              >
                <span className="min-w-0 wrap-anywhere">{copy.viewCart}</span>
              </NextLink>
              <NextLink
                href={checkoutHref as LinkHref}
                prefetch={prefetch}
                data-slot="cart-drawer-checkout"
                onClick={close}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "max-w-full min-w-0 flex-[1.2] basis-36",
                )}
              >
                <span className="min-w-0 wrap-anywhere">{copy.checkout}</span>
              </NextLink>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export { CartDrawerClient };
export type { CartDrawerClientProps };
