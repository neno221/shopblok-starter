"use client";

import { useState } from "react";
import type { VisitorSnapshot } from "./store";
import { useVisitor } from "./use-visitor";

type LoadedVisitor = Exclude<VisitorSnapshot, "unknown">;

/**
 * Tracks a numeric count from the visitor store (D44), marking `changed` true only after the first
 * known count changes so initial page load never announces in a polite live region.
 */
export function useSeenCount(
  pick: (visitor: LoadedVisitor) => number,
): [number | undefined, boolean] {
  const visitor = useVisitor();
  const count = visitor === "unknown" ? undefined : pick(visitor);
  // Adjusted while rendering (the React docs' way of following a value), not in an effect.
  const [seen, setSeen] = useState<{ first?: number; changed: boolean }>({ changed: false });
  if (count !== undefined && seen.first === undefined) setSeen({ first: count, changed: false });
  else if (count !== undefined && !seen.changed && count !== seen.first)
    setSeen({ first: seen.first, changed: true });
  return [count, seen.changed];
}
