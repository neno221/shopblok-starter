// Ours (M9 T136). Lazy chunk loader for MarketSwitcher's Popover/Drawer overlay
// (`market-switcher-overlay.tsx`), keeping Base UI's Drawer and Popover out of storefront
// first-load JS while allowing DS open states to provide the popup synchronously via context
// without mutating module state across SSR requests.
"use client";

import { createContext, type ComponentType, type ReactNode } from "react";
import type { MarketSwitcherPopupProps } from "./market-switcher-overlay";

type MarketSwitcherPopupComponent = ComponentType<MarketSwitcherPopupProps>;
type MarketSwitcherPopupLoader = () => Promise<MarketSwitcherPopupComponent>;

const MarketSwitcherPopupContext = createContext<MarketSwitcherPopupComponent | undefined>(
  undefined,
);

function MarketSwitcherPopupProvider({
  popup,
  children,
}: {
  popup: MarketSwitcherPopupComponent;
  children: ReactNode;
}) {
  return <MarketSwitcherPopupContext value={popup}>{children}</MarketSwitcherPopupContext>;
}

const defaultLoader: MarketSwitcherPopupLoader = () =>
  import("./market-switcher-overlay").then((mod) => mod.MarketSwitcherPopup);

let popupLoader: MarketSwitcherPopupLoader = defaultLoader;
let loaded: MarketSwitcherPopupComponent | undefined;
let inflight: Promise<MarketSwitcherPopupComponent> | undefined;

function getLoadedMarketSwitcherPopup(): MarketSwitcherPopupComponent | undefined {
  return loaded;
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
  MarketSwitcherPopupContext,
  MarketSwitcherPopupProvider,
  resetMarketSwitcherPopupForTest,
};
export type { MarketSwitcherPopupComponent };
