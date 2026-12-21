// D60 (T47): the island that runs `loadVisitor` once after hydration. The `[market]` layout draws
// it (T48) beside the header; it draws nothing. An effect, never the render, which also runs on the
// server, where the store is the process's (D44).
//
// M6 D124 (T97, PR 138 review): the sign-in, registration and sign-out forms end in a redirect, a
// soft navigation inside this layout, so this island stays and would not ask again. Those actions
// leave a mark (`VISITOR_CHANGED_COOKIE`; with or without a PostHog key since M7 T109, for a cart
// held back for its customer, D144): on the next page the island removes it and asks again, so the
// store learns the customer and their cart (PostHog identifies them, or starts a new visitor after
// a sign-out), and, with a key, sends `signed_up` after a registration.
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { takeMark, trackSignedUp } from "../analytics/events";
import { VISITOR_CHANGED_COOKIE } from "../cookie-names";
import { GUEST_WISHLIST_KEY, loadVisitor } from "./source";
import { getSnapshot, setWishlist } from "./store";

function isGuest(): boolean {
  const visitor = getSnapshot();
  return visitor !== "unknown" && visitor.customer === null;
}

export function VisitorSource({ market }: { market: string }) {
  const pathname = usePathname();
  const asked = useRef<string | null>(null);
  useEffect(() => {
    const changed = takeMark(VISITOR_CHANGED_COOKIE);
    if (asked.current === market && !changed) return;
    asked.current = market;
    const asking = loadVisitor(market, window.location.pathname);
    // After the store has the customer, so PostHog has identified them first.
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY) void asking.then(trackSignedUp);
  }, [market, pathname]);
  // A guest's list changed in another tab: the header's count follows, as the hearts do (bug audit
  // 2026-12-19, M17). A customer's list is the server's. A removed list (or cleared storage) may be
  // emptied, or merged into the account by a sign-in there: this tab cannot tell which, so it asks
  // the server who the visitor is now.
  useEffect(() => {
    let mounted = true;
    const onStorage = (event: StorageEvent) => {
      // A `null` key: storage was cleared.
      if ((event.key !== null && event.key !== GUEST_WISHLIST_KEY) || !isGuest()) return;
      const removed = event.key === null || event.newValue === null;
      void import("./wishlist")
        .then(({ readGuestWishlistIds, resetGuestWishlistStore }) => {
          if (!mounted || !isGuest()) return;
          // Its cache may be from before the change: it hears storage only while subscribed.
          resetGuestWishlistStore();
          if (removed) void loadVisitor(market, window.location.pathname);
          else setWishlist(readGuestWishlistIds());
        })
        .catch(() => undefined);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mounted = false;
      window.removeEventListener("storage", onStorage);
    };
  }, [market]);
  return null;
}
