// T52 (D65, SBP cart-popup.md): the header's cart as a browser island. Until a script runs it is
// the header's cart link (VisitorCartButton, with the count once the visitor store has it), which
// opens the cart page. A plain click opens the cart drawer instead: the island asks the server to
// render it (`renderCartDrawer`, the cookie's cart in the market's language) and draws it open. The
// drawer's forms post to the cart page's actions; the island catches each submit and sends it to
// `changeCartInDrawer`, which answers the drawer again, so a change stays in the drawer. After an
// add on a product page (`onAdded`) it draws the quick cart, open, on the line just added. Each
// popup stands in the header's cart link (its button looks the same): the quick cart while it is
// open, the drawer from its first opening on, so focus goes back to its button when it closes, and
// the drawer is read again each time it opens. A failed read opens the cart page.
// T79 (D101): the `templates` global decides both: `miniCart` "page" leaves the link to the cart
// page alone, and `quickCart` "off" shows nothing after an add (the count still follows it).
// T85: which mini cart a click opens (the drawer, or the drawer with picks) is the action's to
// read on the server; the island draws the parts it answers, whose `variant` says which member
// they are, and sends a pick's form to it like the drawer's other forms.
"use client";

import { formatMessage } from "@shopblok/i18n/format";
import type { CartDrawerClientProps } from "@shopblok/ui/organisms/cart-drawer-client";
import type { QuickCartDropdownClientProps } from "@shopblok/ui/organisms/quick-cart-dropdown-client";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { DrawerParts, QuickParts } from "../actions/cart-islands";
import { VisitorCartButton, type VisitorCartButtonProps } from "./cart-button";
import { track } from "../analytics/track";
import { onAdded } from "./cart-events";
import { setCartCount } from "./store";
import { DRAWER_FORMS, MINI_CART_PAGE } from "../cms/template-options";

const DEFAULT_REMOVED = "Removed {title} from your cart.";
const DEFAULT_ERROR = "We could not update your cart. Please try again.";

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
      Component: ComponentType<CartDrawerClientProps>;
      parts: DrawerParts;
      open: boolean;
    }
  | {
      kind: "quick";
      Component: ComponentType<QuickCartDropdownClientProps>;
      parts: QuickParts;
    };

type PendingFocus = { kind: "line"; index: number } | { kind: "promo"; index: number };

const plain = (event: ReactMouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function CartIsland({ market, miniCart, quickCart, ...button }: CartIslandProps) {
  const [shown, setShown] = useState<Shown>({ kind: "link" });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; seq: number }>({ text: "", seq: 0 });
  const pendingFocus = useRef<PendingFocus | null>(null);
  const drawer = miniCart !== MINI_CART_PAGE;

  const announce = (text: string) => {
    setStatus((prev) => ({ text, seq: text === "" ? prev.seq : prev.seq + 1 }));
  };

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

  useEffect(() => {
    if (shown.kind !== "drawer" || !shown.open || pendingFocus.current === null) return;
    const target = pendingFocus.current;
    pendingFocus.current = null;
    const sheet = document.querySelector<HTMLElement>('[data-slot="cart-drawer"]');
    if (sheet === null) return;
    if (target.kind === "line") {
      const buttons = sheet.querySelectorAll<HTMLButtonElement>(
        '[data-slot="cart-line-item-remove"] button',
      );
      if (buttons.length > 0) {
        buttons[Math.min(target.index, buttons.length - 1)]?.focus();
        return;
      }
      const fallback =
        sheet.querySelector<HTMLElement>(
          '[data-slot="empty-state"] a, [data-slot="empty-state"] button',
        ) ?? sheet.querySelector<HTMLElement>('[data-slot="cart-drawer-close"]');
      fallback?.focus();
      return;
    }
    const promoButtons = sheet.querySelectorAll<HTMLButtonElement>(
      '[data-slot="promo-code-remove-button"]',
    );
    if (promoButtons.length > 0) {
      promoButtons[Math.min(target.index, promoButtons.length - 1)]?.focus();
      return;
    }
    const fallback =
      sheet.querySelector<HTMLElement>('[data-slot="promo-code-summary"]') ??
      sheet.querySelector<HTMLElement>('[data-slot="cart-drawer-close"]');
    fallback?.focus();
  }, [shown]);

  /** The drawer, read again and drawn open; the cart page when it cannot be read. */
  const showDrawer = () => {
    const toCartPage = () => window.location.assign(button.href);
    Promise.all([
      import("@shopblok/ui/organisms/cart-drawer-client").then((mod) => mod.CartDrawerClient),
      import("../actions/cart-islands").then((mod) => mod.renderCartDrawer(market)),
    ]).then(([Component, answer]) => {
      if (answer === null) toCartPage();
      else {
        announce("");
        setShown({ kind: "drawer", Component, parts: answer.parts, open: true });
        // D124: only with a PostHog key and the visitor's consent (`track`); the literal guard
        // leaves the call out of a keyless build.
        if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
          track("cart_viewed", { source: "drawer", items: answer.count });
        }
      }
    }, toCartPage);
  };

  const openDrawer = (event: ReactMouseEvent) => {
    const link = (event.target as Element).closest('a[data-slot="cart-button"]');
    if (link === null || !plain(event)) return;
    event.preventDefault();
    showDrawer();
  };

  /** The drawer stays once closed, its button in the link's place, so focus goes back to it. */
  const drawerOpenChange = (open: boolean) => {
    if (open) showDrawer();
    else {
      pendingFocus.current = null;
      announce("");
      setShown((current) => (current.kind === "drawer" ? { ...current, open: false } : current));
    }
  };

  /** The quick cart closed: the link again; focus goes back to what had it before the add. */
  const quickOpenChange = (open: boolean) => {
    if (!open) setShown({ kind: "link" });
  };

  const change = (event: FormEvent<HTMLSpanElement>) => {
    const form = event.target;
    const submit = event.nativeEvent as SubmitEvent;
    // T85: React hands the drawer's submit to this listener twice (once for the body, once for the
    // sheet's portal inside it); the first one prevents it, so a pick is added once, not twice.
    if (shown.kind !== "drawer" || submit.defaultPrevented || !(form instanceof HTMLFormElement))
      return;
    const intent = form.dataset["slot"];
    if (!(DRAWER_FORMS as readonly (string | undefined)[]).includes(intent)) return;
    // Caught before React's own handling of the form's action, which then leaves it.
    event.preventDefault();
    const sheet = form.closest<HTMLElement>('[data-slot="cart-drawer"]');
    let removedTitle: string | undefined;
    if (intent === "cart-line-item-remove" && sheet !== null) {
      const removeForms = [...sheet.querySelectorAll('[data-slot="cart-line-item-remove"]')];
      const index = removeForms.indexOf(form);
      if (index >= 0) pendingFocus.current = { kind: "line", index };
      removedTitle =
        form
          .closest('[data-slot="cart-line-item"]')
          ?.querySelector('[data-slot="cart-line-item-title"]')
          ?.textContent?.trim() || undefined;
    } else if (intent === "promo-code-remove" && sheet !== null) {
      const promoButtons = [...sheet.querySelectorAll('[data-slot="promo-code-remove-button"]')];
      const submitter = submit.submitter;
      const index = submitter instanceof Element ? promoButtons.indexOf(submitter) : -1;
      if (index >= 0) pendingFocus.current = { kind: "promo", index };
    }
    const fallbackError = shown.parts.copy.error ?? DEFAULT_ERROR;
    const data = new FormData(form, submit.submitter);
    setBusy(true);
    import("../actions/cart-islands")
      .then((mod) => mod.changeCartInDrawer(market, intent, data))
      .then(
        (answer) => {
          if (answer === null) {
            pendingFocus.current = null;
            announce(fallbackError);
            return;
          }
          setShown((current) =>
            current.kind === "drawer" ? { ...current, parts: answer.parts } : current,
          );
          setCartCount(answer.count);
          if (intent === "cart-line-item-remove" && removedTitle !== undefined) {
            announce(
              formatMessage(
                answer.parts.copy.removed ?? DEFAULT_REMOVED,
                { title: removedTitle },
                button.locale,
              ),
            );
          }
        },
        () => {
          pendingFocus.current = null;
          announce(fallbackError);
        },
      )
      .finally(() => setBusy(false));
  };

  return (
    <span
      data-slot="cart-island"
      className="contents"
      onClickCapture={drawer && shown.kind === "link" ? openDrawer : undefined}
      onSubmitCapture={change}
    >
      {shown.kind === "drawer" ? (
        <shown.Component
          {...shown.parts}
          open={shown.open}
          onOpenChange={drawerOpenChange}
          busy={busy}
          {...(status.text === "" ? {} : { status })}
        />
      ) : shown.kind === "quick" ? (
        <shown.Component {...shown.parts} open onOpenChange={quickOpenChange} />
      ) : (
        <VisitorCartButton {...button} />
      )}
    </span>
  );
}
