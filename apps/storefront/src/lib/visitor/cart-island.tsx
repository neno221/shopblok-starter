// T52 (D65, SBP cart-popup.md): the header's cart as a browser island. Until a script runs it is
// the header's cart link (VisitorCartButton, with the count once the visitor store has it), which
// opens the cart page. A plain click opens the cart drawer instead: the island lazily loads
// `cart-drawer-shell.tsx` alongside `renderCartDrawer` (the cookie's cart in the market's language)
// and mounts the drawer open. After an add on a product page (`onAdded`) it draws the quick cart,
// open, on the line just added. Each popup stands in the header's cart link (its button looks the
// same): the quick cart while it is open, the drawer from its first opening on, so focus goes back
// to its button when it closes, and the drawer is read again each time it opens. A failed read
// opens the cart page.
// T79 (D101): the `templates` global decides both: `miniCart` "page" leaves the link to the cart
// page alone, and `quickCart` "off" shows nothing after an add (the count still follows it).
// T85: which mini cart a click opens (the drawer, or the drawer with picks) is the action's to
// read on the server; the drawer shell renders the parts it answers and sends a pick's form to it
// like the drawer's other forms.
"use client";

import type { QuickCartDropdownClientProps } from "@shopblok/ui/organisms/quick-cart-dropdown-client";
import { useEffect, useState, type ComponentType, type MouseEvent as ReactMouseEvent } from "react";
import type { DrawerParts, QuickParts } from "../actions/cart-islands";
import { MINI_CART_PAGE } from "../cms/template-options";
import { VisitorCartButton, type VisitorCartButtonProps } from "./cart-button";
import type { CartDrawerShellProps } from "./cart-drawer-shell";
import { onAdded } from "./cart-events";

export type CartIslandProps = VisitorCartButtonProps & {
  /** The market's key, for the actions. */
  market: string;
  /** What a click opens (the `templates` global's `miniCart`): a mini cart, or the cart page. */
  miniCart: string;
  /** What an add on a product page shows (`quickCart`): the quick cart, or nothing. */
  quickCart: "dropdown" | "off";
};

type Shown =
  | {
      kind: "link";
    }
  | {
      kind: "drawer";
      Shell: ComponentType<CartDrawerShellProps>;
      parts: DrawerParts;
    }
  | {
      kind: "quick";
      Component: ComponentType<QuickCartDropdownClientProps>;
      parts: QuickParts;
    };

const plain = (event: ReactMouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function CartIsland({ market, miniCart, quickCart, ...button }: CartIslandProps) {
  const [shown, setShown] = useState<Shown>({ kind: "link" });
  const drawer = miniCart !== MINI_CART_PAGE;

  useEffect(
    () =>
      quickCart === "off"
        ? undefined
        : onAdded((lineId) => {
            if (document.querySelector('[aria-modal="true"]') !== null) return;
            Promise.all([
              import("@shopblok/ui/organisms/quick-cart-dropdown-client").then(
                (mod) => mod.QuickCartDropdownClient,
              ),
              import("../actions/cart-islands").then((mod) => mod.renderQuickCart(market, lineId)),
            ]).then(
              ([Component, parts]) => {
                if (parts !== null && document.querySelector('[aria-modal="true"]') === null) {
                  setShown({ kind: "quick", Component, parts });
                }
              },
              () => undefined,
            );
          }),
    [market, quickCart],
  );

  /** The drawer shell, loaded alongside the server-rendered cart; the cart page when it cannot be read. */
  const showDrawer = () => {
    const toCartPage = () => window.location.assign(button.href);
    Promise.all([
      import("./cart-drawer-shell"),
      import("../actions/cart-islands").then((mod) => mod.renderCartDrawer(market)),
    ]).then(([mod, answer]) => {
      if (answer === null) toCartPage();
      else {
        setShown({ kind: "drawer", Shell: mod.CartDrawerShell, parts: answer.parts });
        mod.trackDrawerViewed(answer.count);
      }
    }, toCartPage);
  };

  const openDrawer = (event: ReactMouseEvent) => {
    const link = (event.target as Element).closest('a[data-slot="cart-button"]');
    if (link === null || !plain(event)) return;
    event.preventDefault();
    showDrawer();
  };

  /** The quick cart closed: the link again; focus goes back to what had it before the add. */
  const quickOpenChange = (open: boolean) => {
    if (!open) setShown({ kind: "link" });
  };

  return (
    <span
      data-slot="cart-island"
      className="contents"
      onClickCapture={drawer && shown.kind === "link" ? openDrawer : undefined}
    >
      {shown.kind === "drawer" ? (
        <shown.Shell market={market} cartHref={button.href} initialParts={shown.parts} />
      ) : shown.kind === "quick" ? (
        <shown.Component {...shown.parts} open onOpenChange={quickOpenChange} />
      ) : (
        <VisitorCartButton {...button} />
      )}
    </span>
  );
}
