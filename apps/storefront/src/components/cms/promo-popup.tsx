// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a, D44, D102; WCAG
// 2.4.11). The `popup` promo banner's island: it shows the offer's card at the window's end corner
// once per visitor and offer, and only after the cookie banner has been answered, so it never opens
// before that answer or over the banner. The server and the first render in the browser draw
// nothing (the visitor store says "unknown" and the popups' store "not shown", D44), so a
// prerendered page is the same for everyone. The card's code (`promo-popup-card.tsx`: the frame,
// Escape, the reserved space, the portal) is loaded by `next/dynamic` only when this decides to
// show it, so it is in no route's first load (D102; `first-load.ts`' `keptOut`). The card's
// contents come from the server (the popup member draws them), so nothing here formats a word.
"use client";

import dynamic from "next/dynamic";
import {
  getBottomStackHeight,
  getBottomStackServerHeight,
  subscribeBottomStack,
} from "@shopblok/ui/organisms/cookie-consent-reserve";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  claimOffer,
  closeOffer,
  isShowing,
  isShowingOnServer,
  mountPopup,
  shownHere,
  subscribePromoPopups,
} from "../../lib/visitor/promo-popups";
import { useVisitor } from "../../lib/visitor/use-visitor";

const PromoPopupCard = dynamic(() => import("./promo-popup-card"), { ssr: false });

export type PromoPopupProps = {
  /** The offer: the block's id, which the visitor sees once. */
  offer: string;
  /** The id of the offer's heading in `children`, which names the card. */
  labelledBy: string;
  /** "Close", the close button's name. */
  closeLabel: string;
  /** The block's `visibility`: the offer is claimed only where the block is shown. */
  visibility?: "all" | "mobile" | "desktop" | undefined;
  /** The card's contents, drawn on the server. */
  children: ReactNode;
};

export function PromoPopup({
  offer,
  labelledBy,
  closeLabel,
  visibility,
  children,
}: PromoPopupProps) {
  const visitor = useVisitor();
  // Only once the cookie banner is answered (it is shown while `consent` is null).
  const answered = visitor !== "unknown" && visitor.consent !== null;
  const stackHeight = useSyncExternalStore(
    subscribeBottomStack,
    getBottomStackHeight,
    getBottomStackServerHeight,
  );
  const [viewportHeight, setViewportHeight] = useState(0);
  useEffect(() => {
    const measure = () => setViewportHeight(window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  // One token per mounted popup: the offer shows for the popup that claimed it, and no other.
  const [owner] = useState(() => ({}));
  const open = useSyncExternalStore(
    subscribePromoPopups,
    () => isShowing(offer, owner),
    isShowingOnServer,
  );
  useEffect(() => mountPopup(owner), [owner]);
  useEffect(() => {
    if (
      answered &&
      viewportHeight > 0 &&
      stackHeight <= 0.3 * viewportHeight &&
      shownHere(visibility)
    ) {
      claimOffer(offer, owner);
    }
  }, [answered, offer, owner, stackHeight, viewportHeight, visibility]);
  const close = useCallback(() => closeOffer(offer), [offer]);
  return open ? (
    <PromoPopupCard labelledBy={labelledBy} closeLabel={closeLabel} onClose={close}>
      {children}
    </PromoPopupCard>
  ) : null;
}

// T87: what `first-load.ts`' `keptOut` finds this module's chunks by (it loads with its block).
PromoPopup.displayName = "shopblok:promo-banner-popup";
