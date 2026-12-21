// Post-interaction runtime for CartIsland's drawer (T52, D65, T85): loaded lazily on plain click
// of the header's cart link so CartDrawerClient, form submit interception, busy/status live-region
// announcements, and post-removal focus restoration stay out of `[market]/layout.tsx`'s first-load
// JS (`first-load.ts`).
"use client";

import { CartDrawerClient } from "@shopblok/ui/organisms/cart-drawer-client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { changeCartInDrawer, renderCartDrawer, type DrawerParts } from "../actions/cart-islands";
import { track } from "../analytics/track";
import { DRAWER_FORMS } from "../cms/template-options";
import { setCartCount } from "./store";

const DEFAULT_REMOVED = "Removed {title} from your cart.";
const DEFAULT_ERROR = "We could not update your cart. Please try again.";

type PendingFocus = { kind: "line"; index: number } | { kind: "promo"; index: number };

export type CartDrawerShellProps = {
  /** The market's key, for the actions. */
  market: string;
  /** Fallback cart page URL if re-reading the drawer fails. */
  cartHref: string;
  /** Initial server-rendered drawer parts from the opening click. */
  initialParts: DrawerParts;
};

/** D124: only with a PostHog key and the visitor's consent (`track`); the literal guard leaves the call out of a keyless build. */
export function trackDrawerViewed(count: number) {
  if (process.env.NEXT_PUBLIC_POSTHOG_KEY) {
    track("cart_viewed", { source: "drawer", items: count });
  }
}

export function CartDrawerShell({ market, cartHref, initialParts }: CartDrawerShellProps) {
  const [parts, setParts] = useState(initialParts);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; seq: number }>({ text: "", seq: 0 });
  const pendingFocus = useRef<PendingFocus | null>(null);

  const announce = (text: string) => {
    setStatus((prev) => ({ text, seq: text === "" ? prev.seq : prev.seq + 1 }));
  };

  useEffect(() => {
    if (!open || pendingFocus.current === null) return;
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
  }, [open, parts]);

  /** The drawer stays once closed, its button in the link's place, so focus goes back to it. */
  const drawerOpenChange = (next: boolean) => {
    if (next) {
      const toCartPage = () => window.location.assign(cartHref);
      renderCartDrawer(market).then((answer) => {
        if (answer === null) toCartPage();
        else {
          announce("");
          setParts(answer.parts);
          setOpen(true);
          trackDrawerViewed(answer.count);
        }
      }, toCartPage);
    } else {
      pendingFocus.current = null;
      announce("");
      setOpen(false);
    }
  };

  const change = (event: FormEvent<HTMLSpanElement>) => {
    const form = event.target;
    const submit = event.nativeEvent as SubmitEvent;
    // T85: React hands the drawer's submit to this listener twice (once for the body, once for the
    // sheet's portal inside it); the first one prevents it, so a pick is added once, not twice.
    if (submit.defaultPrevented || !(form instanceof HTMLFormElement)) return;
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
    const fallbackError = parts.copy.error ?? DEFAULT_ERROR;
    const data = new FormData(form, submit.submitter);
    setBusy(true);
    changeCartInDrawer(market, intent, data)
      .then(
        (answer) => {
          if (answer === null) {
            pendingFocus.current = null;
            announce(fallbackError);
            return;
          }
          setParts(answer.parts);
          setCartCount(answer.count);
          if (intent === "cart-line-item-remove" && removedTitle !== undefined) {
            announce(
              (answer.parts.copy.removed ?? DEFAULT_REMOVED).replace("{title}", removedTitle),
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
    <span className="contents" onSubmitCapture={change}>
      <CartDrawerClient
        {...parts}
        open={open}
        onOpenChange={drawerOpenChange}
        busy={busy}
        {...(status.text === "" ? {} : { status })}
      />
    </span>
  );
}

CartDrawerShell.displayName = "shopblok:cart-drawer-shell";
