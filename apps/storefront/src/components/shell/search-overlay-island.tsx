// D66 (T48): the header's search. SearchOverlay asks at every change of its field; this waits
// 250 ms after the last one, aborts the question on its way, and asks `/next/search` (T50's
// handler, `lib/listing/handlers.ts`) for the market. An answer that is not a result (a 503 while
// Medusa is down) is "no results" for that query, so the overlay says so instead of spinning; a
// request the network refused is the same. The recent queries are the browser's (`recent-searches.ts`).
// Enter with nothing highlighted submits the overlay's GET form to `{m}/search`, with or without
// this island.
// T113 (D150) & C4: SSR and initial hydration render a real `<a href={action}>` so search works
// with JavaScript disabled and before hydration (mirroring `CartIsland`). Hover/focus preloads
// `SearchOverlayFrame` and `SearchOverlayPanel` (`keptOut` in `first-load.ts`). A plain left-click
// intercepts navigation, opens the dialog, and restores focus to the trigger on close; a failed
// module load navigates to `action`.
"use client";

import type { Messages } from "@shopblok/i18n";
import type { SearchResult } from "@shopblok/registry/contracts";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import type { SearchOverlayFrameProps } from "@shopblok/ui/organisms/search-overlay-frame";
import type { SearchOverlayPanelProps } from "@shopblok/ui/organisms/search-overlay-panel";
import { SearchIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  clearRecentSearches,
  getRecentSearches,
  getServerRecentSearches,
  subscribeRecentSearches,
} from "../../lib/visitor/recent-searches";

/** Where the island asks. */
export const SEARCH_ROUTE = "/next/search";
/** How long the island waits after the last key, in milliseconds. */
export const SEARCH_DELAY = 250;

export type SearchOverlayIslandProps = {
  /** The market's key, which the handler needs (route handlers have no root params). */
  market: string;
  /** The search page the overlay's form GETs, `{m}/search`. */
  action: string;
  copy: Messages["organisms"]["searchOverlay"];
  priceCopy: Messages["molecules"]["priceBlock"];
  locale: string;
  prefetch?: boolean | null;
  /** Mega-menu wide field look from `lg` up, matching `HeaderWideSearch`. */
  wide?: boolean;
  fetcher?: typeof fetch;
};

type Frame = ComponentType<SearchOverlayFrameProps>;
type Panel = ComponentType<SearchOverlayPanelProps>;
type OverlayParts = { Frame: Frame; Panel: Panel };

/** The panel and frame once fetched, so another page's header has them at once. */
let panelOnItsWay: Promise<Panel> | undefined;
let loadedOverlay: OverlayParts | undefined;
let overlayOnItsWay: Promise<OverlayParts> | undefined;

/** Fetches the panel's module once; a failed fetch is forgotten, so the next reach asks again. */
export function loadSearchPanel(): Promise<Panel> {
  panelOnItsWay ??= import("@shopblok/ui/organisms/search-overlay-panel").then(
    (module) => module.SearchOverlayPanel,
    (error: unknown) => {
      panelOnItsWay = undefined;
      throw error;
    },
  );
  return panelOnItsWay;
}

/** Fetches both frame and panel modules once; a failed fetch is forgotten so retry works. */
function loadSearchOverlay(): Promise<OverlayParts> {
  overlayOnItsWay ??= Promise.all([
    import("@shopblok/ui/organisms/search-overlay-frame").then(
      (module) => module.SearchOverlayFrame,
    ),
    loadSearchPanel(),
  ]).then(
    ([Frame, Panel]) => (loadedOverlay = { Frame, Panel }),
    (error: unknown) => {
      overlayOnItsWay = undefined;
      throw error;
    },
  );
  return overlayOnItsWay;
}

const plain = (event: ReactMouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const WIDE_TRIGGER_CLASS =
  "inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-md text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring lg:h-auto lg:min-h-11 lg:w-full lg:justify-start lg:border lg:border-input lg:px-4 lg:text-muted-foreground";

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

export function SearchOverlayIsland({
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
  const [shown, setShown] = useState<{ parts: OverlayParts; open: boolean } | null>(null);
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

  function preload() {
    void loadSearchOverlay().catch(() => undefined);
  }

  function handleClick(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (!plain(event)) return;
    event.preventDefault();
    if (loadedOverlay !== undefined) {
      setShown({ parts: loadedOverlay, open: true });
      return;
    }
    loadSearchOverlay().then(
      (parts) => {
        setShown({ parts, open: true });
      },
      () => {
        window.location.assign(action);
      },
    );
  }

  if (shown === null) {
    return (
      <a
        href={action}
        data-slot="search-overlay-trigger"
        className={wide ? WIDE_TRIGGER_CLASS : buttonVariants({ variant: "ghost", size: "icon" })}
        onPointerEnter={preload}
        onPointerDown={preload}
        onFocus={preload}
        onClick={handleClick}
      >
        <Icon icon={SearchIcon} size="md" />
        <span className={wide ? "sr-only lg:not-sr-only lg:wrap-anywhere" : "sr-only"}>
          {copy.open}
        </span>
      </a>
    );
  }

  const { Frame, Panel } = shown.parts;
  return (
    <Frame
      open={shown.open}
      onOpenChange={(open) =>
        setShown((current) => (current === null ? null : { ...current, open }))
      }
      panel={Panel}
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
