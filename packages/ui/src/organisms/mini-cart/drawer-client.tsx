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
// - The links close the sheet: the page they open is another route of the same layout, where a sheet
//   left open would cover it.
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
    /** Announced politely when a line is removed from the drawer (ICU `{title}`). */
    removed?: string;
    /** Announced politely when a drawer update fails. */
    error?: string;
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
  /** True while a cart mutation is in flight in the drawer (`aria-busy` on the body). */
  busy?: boolean;
  /** Polite status message announced inside the drawer (removals, errors). */
  status?: { text: string; seq: number };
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
  busy = false,
  status,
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
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    setOpen(false);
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
        showCloseButton={false}
        data-slot="cart-drawer"
        data-variant={variant}
        initialFocus={defaultOpen === true ? takesFocusWhenOpenedByAReader : undefined}
        className={cn(
          "gap-0 motion-reduce:transition-none data-[side=inline-end]:w-[90%] data-[side=inline-end]:sm:max-w-md",
          popupClassName,
        )}
      >
        <div
          data-slot="cart-drawer-header"
          className="flex shrink-0 items-center justify-between gap-2 border-b py-2 ps-4 pe-2"
        >
          <SheetTitle className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-base wrap-anywhere">
            <span>{copy.title}</span>
            <span className="text-sm font-normal text-muted-foreground">{copy.count}</span>
          </SheetTitle>
          <SheetClose
            data-slot="cart-drawer-close"
            render={<Button variant="ghost" size="icon" className="shrink-0" />}
          >
            <Icon icon={XIcon} />
            <span className="sr-only">{copy.close}</span>
          </SheetClose>
        </div>
        <div
          data-slot="cart-drawer-body"
          aria-busy={busy || undefined}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
        >
          {body}
        </div>
        <p role="status" aria-live="polite" data-slot="cart-drawer-status" className="sr-only">
          {status?.text ? <span key={status.seq}>{status.text}</span> : null}
        </p>
        {summary === undefined ? null : (
          <div
            data-slot="cart-drawer-foot"
            className="flex shrink-0 flex-col gap-3 border-t bg-popover p-4"
          >
            {summary}
            <p className="text-sm text-muted-foreground wrap-break-word">{copy.note}</p>
            <div className="flex flex-wrap gap-2">
              <NextLink
                href={checkoutHref as LinkHref}
                prefetch={prefetch}
                data-slot="cart-drawer-checkout"
                onClick={close}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "max-w-full min-w-0 flex-[2] basis-40",
                )}
              >
                <span className="min-w-0 wrap-anywhere">{copy.checkout}</span>
              </NextLink>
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
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export { CartDrawerClient };
export type { CartDrawerClientProps };
