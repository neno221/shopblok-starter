// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { SearchResult } from "@shopblok/registry/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberSearch, resetRecentSearches } from "../../lib/visitor/recent-searches";

// D66 & C4: SSR renders a real `<a href={action}>` trigger; hover/focus preloads the overlay
// chunks, and plain left-click swaps in SearchOverlayFrame with SearchOverlayPanel.
const overlay = vi.hoisted(() => ({
  props: undefined as Record<string, unknown> | undefined,
  panelLoads: 0,
  frameLoads: 0,
  failPanel: false,
}));
vi.mock("@shopblok/ui/organisms/search-overlay-frame", () => {
  overlay.frameLoads += 1;
  return {
    SearchOverlayFrame: (props: Record<string, unknown>) => {
      overlay.props = props;
      return null;
    },
  };
});
vi.mock("@shopblok/ui/organisms/search-overlay-panel", () => {
  overlay.panelLoads += 1;
  if (overlay.failPanel) throw new Error("ChunkLoadError");
  return {
    SearchOverlayPanel: function PanelStandIn() {
      return null;
    },
  };
});

import { SEARCH_DELAY, SearchOverlayIsland } from "./search-overlay-island";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const found: SearchResult = {
  query: "dre",
  total: 1,
  products: [],
  categories: [{ label: "Dresses", href: "/us/categories/dresses" }],
  suggestions: ["dress"],
};

let root: Root;
let container: HTMLElement;

async function mount(fetcher: typeof fetch, extra: { wide?: boolean } = {}) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <SearchOverlayIsland
        market="en-us"
        action="/us/search"
        copy={catalogs.en.organisms.searchOverlay}
        priceCopy={catalogs.en.molecules.priceBlock}
        locale="en-US"
        prefetch={false}
        fetcher={fetcher}
        {...extra}
      />,
    ),
  );
}

async function waitUntil(check: () => void) {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await act(async () => {
        await new Promise<void>((resolve) => setImmediate(resolve));
      });
    }
  }
}

async function clickTrigger() {
  const link = container.querySelector<HTMLAnchorElement>('[data-slot="search-overlay-trigger"]');
  expect(link).not.toBeNull();
  await act(async () => {
    link!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function openTrigger() {
  await clickTrigger();
  await waitUntil(() => {
    expect(overlay.props).toBeDefined();
  });
}

const props = () => overlay.props ?? {};
const type = (query: string) =>
  act(async () => (props()["onQueryChange"] as (query: string) => void)(query));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  window.localStorage.clear();
  resetRecentSearches();
  overlay.props = undefined;
  overlay.failPanel = false;
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.doUnmock("@shopblok/ui/organisms/search-overlay-panel");
});

describe("SearchOverlayIsland SSR link & lazy panel (T113, C4)", () => {
  // First in the file: verifies SSR link, hover preload once, and click opening the overlay.
  it("SSR-renders a real anchor link to the search page and lazy-loads overlay on interaction", async () => {
    const html = renderToStaticMarkup(
      <SearchOverlayIsland
        market="en-us"
        action="/us/search"
        copy={catalogs.en.organisms.searchOverlay}
        priceCopy={catalogs.en.molecules.priceBlock}
        locale="en-US"
        prefetch={false}
      />,
    );
    expect(html).toContain('<a href="/us/search" data-slot="search-overlay-trigger"');
    expect(overlay.panelLoads).toBe(0);
    expect(overlay.frameLoads).toBe(0);

    await mount(vi.fn() as unknown as typeof fetch);
    const link = container.querySelector<HTMLAnchorElement>('[data-slot="search-overlay-trigger"]');
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/us/search");
    expect(overlay.props).toBeUndefined();

    // Modifier click is NOT intercepted (lets browser open in a new tab).
    const modEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      ctrlKey: true,
    });
    await act(async () => {
      link!.dispatchEvent(modEvent);
    });
    expect(modEvent.defaultPrevented).toBe(false);
    expect(overlay.props).toBeUndefined();

    // Focus/hover preloads once (React synthesizes onFocus from focusin / focus()).
    await act(async () => {
      link!.focus();
    });
    await waitUntil(() => {
      expect(overlay.panelLoads).toBe(1);
      expect(overlay.frameLoads).toBe(1);
    });

    // Plain left-click opens the overlay frame with the loaded panel.
    await openTrigger();
    expect(props()["open"]).toBe(true);
    expect((props()["panel"] as { name: string } | undefined)?.name).toBe("PanelStandIn");
    expect(overlay.panelLoads).toBe(1);
  });

  it("renders wide mega-menu styling when wide is set", async () => {
    await mount(vi.fn() as unknown as typeof fetch, { wide: true });
    const link = container.querySelector<HTMLAnchorElement>('[data-slot="search-overlay-trigger"]');
    expect(link?.className).toContain("lg:w-full");
    expect(link?.querySelector("span")?.className).toContain("lg:not-sr-only");
  });

  it("navigates to action if loading the overlay rejects", async () => {
    vi.useRealTimers();
    vi.resetModules();
    vi.doMock("@shopblok/ui/organisms/search-overlay-panel", () => {
      throw new Error("ChunkLoadError");
    });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, href: window.location.href });
    const { SearchOverlayIsland: FreshIsland } = await import("./search-overlay-island");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <FreshIsland
          market="en-us"
          action="/us/search"
          copy={catalogs.en.organisms.searchOverlay}
          priceCopy={catalogs.en.molecules.priceBlock}
          locale="en-US"
          prefetch={false}
        />,
      ),
    );
    await clickTrigger();
    await waitUntil(() => {
      expect(assign).toHaveBeenCalledWith("/us/search");
    });
  });
});

describe("SearchOverlayIsland (D66)", () => {
  it("asks once the visitor stops typing, for the market, and draws the answer", async () => {
    const fetcher = vi.fn(async () => Response.json(found));
    await mount(fetcher as unknown as typeof fetch);
    await openTrigger();
    expect(props()["search"]).toEqual({ action: "/us/search", query: "" });
    await type("d");
    await type("dr");
    await type("dre ");
    expect(props()["loading"]).toBe(true);
    await wait(SEARCH_DELAY - 1);
    expect(fetcher).not.toHaveBeenCalled();
    await wait(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/next/search?market=en-us&q=dre");
    expect(init.credentials).toBe("same-origin");
    expect(props()["result"]).toEqual({ ...found, query: "dre " });
    expect(props()["loading"]).toBe(false);
  });

  it("aborts the question on its way when the visitor types again", async () => {
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          signals.push(init.signal!);
          init.signal!.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
          if (signals.length === 2) resolve(Response.json({ ...found, query: "dress" }));
        }),
    );
    await mount(fetcher as unknown as typeof fetch);
    await openTrigger();
    await type("dre");
    await wait(SEARCH_DELAY);
    await type("dress");
    expect(signals[0]?.aborted).toBe(true);
    await wait(SEARCH_DELAY);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((props()["result"] as SearchResult).query).toBe("dress");
  });

  it.each([
    ["a 404 (no handler until T50)", async () => new Response("", { status: 404 })],
    ["an answer that is not a result", async () => Response.json({ hits: [] })],
    ["a refused request", async () => Promise.reject(new TypeError("offline"))],
  ])("says there are no results for %s", async (_, answer) => {
    await mount(vi.fn(answer) as unknown as typeof fetch);
    await openTrigger();
    await type("hat");
    await wait(SEARCH_DELAY);
    expect(props()["result"]).toEqual({
      query: "hat",
      total: 0,
      products: [],
      categories: [],
      suggestions: [],
    });
    expect(props()["loading"]).toBe(false);
  });

  it("asks nothing and aborts its question once it is gone", async () => {
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>(() => {
          signals.push(init.signal!);
        }),
    );
    await mount(fetcher as unknown as typeof fetch);
    await openTrigger();
    await type("dre");
    await wait(SEARCH_DELAY);
    await type("dress");
    await act(async () => root.unmount());
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    await wait(SEARCH_DELAY);
    expect(fetcher).toHaveBeenCalledTimes(1);
    root = createRoot(container);
  });

  it("clears the result for an empty field, without asking", async () => {
    const fetcher = vi.fn(async () => Response.json(found));
    await mount(fetcher as unknown as typeof fetch);
    await openTrigger();
    await type("dre");
    await type("  ");
    await wait(SEARCH_DELAY);
    expect(fetcher).not.toHaveBeenCalled();
    expect(props()["result"]).toBeUndefined();
    expect(props()["loading"]).toBe(false);
  });

  it("shows the browser's recent searches, and offers to clear them only when there are some", async () => {
    await mount(vi.fn() as unknown as typeof fetch);
    await openTrigger();
    expect(props()["recent"]).toEqual([]);
    expect(props()["onClearRecent"]).toBeUndefined();
    await act(async () => rememberSearch("boots"));
    expect(props()["recent"]).toEqual(["boots"]);
    await act(async () => (props()["onClearRecent"] as () => void)());
    expect(props()["recent"]).toEqual([]);
  });
});
