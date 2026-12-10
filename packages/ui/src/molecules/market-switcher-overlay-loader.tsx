// Ours (M9 T136). Lazy chunk loader for MarketSwitcher's Popover/Drawer overlay
// (`market-switcher-overlay.tsx`), keeping Base UI's Drawer and Popover out of storefront
// first-load JS while allowing DS open states and Vitest suites to register it synchronously.
"use client";

import type { ComponentType } from "react";
import type { MarketSwitcherPopupProps } from "./market-switcher-overlay";

type MarketSwitcherPopupComponent = ComponentType<MarketSwitcherPopupProps>;
type MarketSwitcherPopupLoader = () => Promise<MarketSwitcherPopupComponent>;

const defaultLoader: MarketSwitcherPopupLoader = () =>
  import("./market-switcher-overlay").then((mod) => mod.MarketSwitcherPopup);

let popupLoader: MarketSwitcherPopupLoader = defaultLoader;
let loaded: MarketSwitcherPopupComponent | undefined;
let inflight: Promise<MarketSwitcherPopupComponent> | undefined;

function getLoadedMarketSwitcherPopup(): MarketSwitcherPopupComponent | undefined {
  return loaded;
}

function registerMarketSwitcherPopup(component: MarketSwitcherPopupComponent): void {
  loaded = component;
}

function loadMarketSwitcherPopup(): Promise<MarketSwitcherPopupComponent> {
  if (loaded !== undefined) return Promise.resolve(loaded);
  inflight ??= popupLoader().then(
    (component) => (loaded = component),
    (error: unknown) => {
      inflight = undefined;
      throw error;
    },
  );
  return inflight;
}

function resetMarketSwitcherPopupForTest(loader: MarketSwitcherPopupLoader = defaultLoader): void {
  popupLoader = loader;
  loaded = undefined;
  inflight = undefined;
}

export {
  getLoadedMarketSwitcherPopup,
  loadMarketSwitcherPopup,
  registerMarketSwitcherPopup,
  resetMarketSwitcherPopupForTest,
};
export type { MarketSwitcherPopupComponent };
