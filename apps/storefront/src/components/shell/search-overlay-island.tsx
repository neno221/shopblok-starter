// D66 (T48), T113 (D150) & C4: SSR and initial hydration render a real `<a href={action}>` so
// search works with JavaScript disabled and before hydration (mirroring `CartIsland`). Hover/focus
// preloads `search-overlay-runtime.tsx` (which holds `SearchOverlayFrame`, `SearchOverlayPanel`,
// `recent-searches`, and live query handling — kept out of first load in `first-load.ts`). A plain
// left-click intercepts navigation, mounts the runtime dialog open, and restores focus to the
// trigger on close; a failed module load navigates to `action`.
"use client";

import type { Messages } from "@shopblok/i18n";
import { buttonVariants } from "@shopblok/ui/atoms/button";
import { Icon } from "@shopblok/ui/atoms/icon";
import type { SearchOverlayPanelProps } from "@shopblok/ui/organisms/search-overlay-panel";
import { SearchIcon } from "lucide-react";
import { useState, type ComponentType, type MouseEvent as ReactMouseEvent } from "react";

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

type Panel = ComponentType<SearchOverlayPanelProps>;
type Runtime = ComponentType<SearchOverlayIslandProps>;
type RuntimeModule = {
  SearchOverlayRuntime: Runtime;
  SearchOverlayPanel: Panel;
};

/** The runtime module once fetched, so another page's header has it at once. */
let loadedRuntime: RuntimeModule | undefined;
let runtimeOnItsWay: Promise<RuntimeModule> | undefined;

/** Fetches the search overlay runtime once; a failed fetch is forgotten so retry works. */
function loadSearchRuntime(): Promise<RuntimeModule> {
  runtimeOnItsWay ??= import("./search-overlay-runtime").then(
    (module) => (loadedRuntime = module),
    (error: unknown) => {
      runtimeOnItsWay = undefined;
      throw error;
    },
  );
  return runtimeOnItsWay;
}

/** Fetches the panel's module via the overlay runtime once; a failed fetch is forgotten so retry works. */
export function loadSearchPanel(): Promise<Panel> {
  return loadSearchRuntime().then((module) => module.SearchOverlayPanel);
}

const plain = (event: ReactMouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const WIDE_TRIGGER_CLASS =
  "inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-md text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring lg:h-auto lg:min-h-11 lg:w-full lg:justify-start lg:border lg:border-input lg:px-4 lg:text-muted-foreground";

export function SearchOverlayIsland(props: SearchOverlayIslandProps) {
  const { action, copy, wide = false } = props;
  const [shown, setShown] = useState<{ Runtime: Runtime } | null>(null);

  function preload() {
    void loadSearchRuntime().catch(() => undefined);
  }

  function handleClick(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (!plain(event)) return;
    event.preventDefault();
    if (loadedRuntime !== undefined) {
      setShown({ Runtime: loadedRuntime.SearchOverlayRuntime });
      return;
    }
    loadSearchRuntime().then(
      (module) => {
        setShown({ Runtime: module.SearchOverlayRuntime });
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

  return <shown.Runtime {...props} />;
}
