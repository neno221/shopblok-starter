// Post-interaction runtime for SearchOverlayIsland (D66, D150, C4): loaded lazily on hover/focus
// preload or plain left-click so SearchOverlayFrame, SearchOverlayPanel, recent-searches, and the
// live query debounce/abort logic stay out of the root layout's first-load JS (`first-load.ts`).
"use client";

import type { SearchResult } from "@shopblok/registry/contracts";
import { SearchOverlayFrame } from "@shopblok/ui/organisms/search-overlay-frame";
import { SearchOverlayPanel } from "@shopblok/ui/organisms/search-overlay-panel";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  clearRecentSearches,
  getRecentSearches,
  getServerRecentSearches,
  subscribeRecentSearches,
} from "../../lib/visitor/recent-searches";
import { SEARCH_DELAY, SEARCH_ROUTE, type SearchOverlayIslandProps } from "./search-overlay-island";

const nothingFor = (query: string): SearchResult => ({
  query,
  total: 0,
  products: [],
  categories: [],
  suggestions: [],
});

function isResult(body: unknown): body is SearchResult {
  if (typeof body !== "object" || body === null) return false;
  const { query, total, products, categories, suggestions } = body as Record<string, unknown>;
  return (
    typeof query === "string" &&
    typeof total === "number" &&
    Array.isArray(products) &&
    Array.isArray(categories) &&
    Array.isArray(suggestions)
  );
}

export function SearchOverlayRuntime({
  market,
  action,
  copy,
  priceCopy,
  locale,
  prefetch,
  wide = false,
  fetcher,
}: SearchOverlayIslandProps) {
  const recent = useSyncExternalStore(
    subscribeRecentSearches,
    getRecentSearches,
    getServerRecentSearches,
  );
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState<SearchResult | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; abort: AbortController }>(
    undefined,
  );

  // Nothing outlives the island: a question on its way when the header goes is dropped (PR 75
  // review, item 5).
  useEffect(
    () => () => {
      if (pending.current === undefined) return;
      clearTimeout(pending.current.timer);
      pending.current.abort.abort();
      pending.current = undefined;
    },
    [],
  );

  function ask(query: string) {
    if (pending.current !== undefined) {
      clearTimeout(pending.current.timer);
      pending.current.abort.abort();
      pending.current = undefined;
    }
    const text = query.trim();
    if (text === "") {
      setResult(undefined);
      setLoading(false);
      return;
    }
    setLoading(true);
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const url = `${SEARCH_ROUTE}?${new URLSearchParams({ market, q: text })}`;
      (fetcher ?? fetch)(url, { signal: abort.signal, credentials: "same-origin" })
        .then(async (response) => {
          const body: unknown = response.ok ? await response.json() : undefined;
          return isResult(body) ? { ...body, query } : nothingFor(query);
        })
        .catch((error: unknown) => {
          if (abort.signal.aborted) throw error;
          return nothingFor(query);
        })
        .then(
          (answer) => {
            setResult(answer);
            setLoading(false);
          },
          () => undefined,
        );
    }, SEARCH_DELAY);
    pending.current = { timer, abort };
  }

  return (
    <SearchOverlayFrame
      open={open}
      onOpenChange={setOpen}
      panel={SearchOverlayPanel}
      wide={wide}
      search={{ action, query: "" }}
      recent={[...recent]}
      result={result}
      loading={loading}
      copy={copy}
      priceCopy={priceCopy}
      locale={locale}
      prefetch={prefetch}
      onQueryChange={ask}
      onClearRecent={recent.length === 0 ? undefined : clearRecentSearches}
    />
  );
}

SearchOverlayRuntime.displayName = "shopblok:search-overlay-runtime";

export { SearchOverlayPanel };
