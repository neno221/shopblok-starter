// The server's results on a listing page, and the signal that draws them anew (audit H25). The
// island hides them by CSS while the URL has a filter or a sort, so their forms keep what the
// shopper ticked before the first "Apply", and would show it again after "Clear all". The forms are
// uncontrolled and their props never changed, so when the island says the URL went back to clean,
// the results are remounted by a new key. A client component because the key is state; the results
// are still rendered on the server and handed in as children, so they stay in the static HTML (D59).
// It draws no element, which the island's `peer` class needs.
"use client";

import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";

const listeners = new Set<() => void>();

/** The listing's URL has gone back to clean: the island's to say. */
export function listingWentClean(): void {
  for (const listener of listeners) listener();
}

export function ServerResults({ children }: { children: ReactNode }) {
  const [drawn, setDrawn] = useState(0);
  // A layout effect, so it listens before any effect that says so, in whatever order the two are
  // mounted (or shown again).
  useLayoutEffect(() => {
    const redraw = () => setDrawn((n) => n + 1);
    listeners.add(redraw);
    return () => {
      listeners.delete(redraw);
    };
  }, []);
  return <Fragment key={drawn}>{children}</Fragment>;
}
