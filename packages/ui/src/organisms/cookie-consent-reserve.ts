// Ours (T23, T123; SETUP.md "Cookie consent (T23)"). Shared viewport-bottom reservation for
// fixed bottom overlays (`banner`, `tray`, `atc`, corner `popup`) so none overlaps page footer
// controls or each other.

type BottomBarKind = "banner" | "tray" | "atc" | "popup";

const SCROLL_PADDING = "scroll-padding-block-end";
const PADDING = "padding-block-end";
const BOTTOM_STACK = "--bottom-stack";
const BOTTOM_BAR_MAX = "--bottom-bar-max";
const BAR_OFFSET = "--bar-offset";

const entries = new Map<HTMLElement, BottomBarKind>();
const listeners = new Set<() => void>();

let stackHeight = 0;
let before:
  | {
      scrollPadding: string;
      padding: string;
      bottomStack: string;
      bottomBarMax: string;
    }
  | undefined;

function emitStack() {
  for (const listener of listeners) listener();
}

function restoreStyleProperty(root: HTMLElement, prop: string, previous: string) {
  if (previous === "") root.style.removeProperty(prop);
  else root.style.setProperty(prop, previous);
}

function restoreRoot() {
  if (before === undefined) return;
  const root = document.documentElement;
  restoreStyleProperty(root, SCROLL_PADDING, before.scrollPadding);
  restoreStyleProperty(root, PADDING, before.padding);
  restoreStyleProperty(root, BOTTOM_STACK, before.bottomStack);
  restoreStyleProperty(root, BOTTOM_BAR_MAX, before.bottomBarMax);
  before = undefined;
}

function apply() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  let bannerHeight = 0;
  let trayHeight = 0;
  let atcHeight = 0;
  let popupHeight = 0;
  let connectedCount = 0;

  for (const [el, kind] of entries) {
    if (!el.isConnected) {
      entries.delete(el);
      continue;
    }
    connectedCount += 1;
    const height = Math.ceil(el.getBoundingClientRect().height);
    if (kind === "banner") {
      if (height > bannerHeight) bannerHeight = height;
    } else if (kind === "tray") {
      if (height > trayHeight) trayHeight = height;
    } else if (kind === "atc") {
      if (height > atcHeight) atcHeight = height;
    } else if (height > popupHeight) {
      popupHeight = height;
    }
  }

  for (const [el, kind] of entries) {
    if (!el.isConnected) continue;
    if (kind === "banner") el.style.setProperty(BAR_OFFSET, "0px");
    else if (kind === "tray") el.style.setProperty(BAR_OFFSET, `${bannerHeight}px`);
    else if (kind === "atc") el.style.setProperty(BAR_OFFSET, `${bannerHeight + trayHeight}px`);
  }

  const nextStackHeight = bannerHeight + trayHeight + atcHeight;
  const stackChanged = nextStackHeight !== stackHeight;
  stackHeight = nextStackHeight;

  const totalReserved = nextStackHeight + popupHeight;
  if (connectedCount === 0) {
    restoreRoot();
    if (stackChanged) emitStack();
    return;
  }

  if (before === undefined) {
    before = {
      scrollPadding: root.style.getPropertyValue(SCROLL_PADDING),
      padding: root.style.getPropertyValue(PADDING),
      bottomStack: root.style.getPropertyValue(BOTTOM_STACK),
      bottomBarMax: root.style.getPropertyValue(BOTTOM_BAR_MAX),
    };
  }

  const px = `${totalReserved}px`;
  root.style.setProperty(SCROLL_PADDING, px);
  root.style.setProperty(PADDING, px);

  if (nextStackHeight > 0) root.style.setProperty(BOTTOM_STACK, `${nextStackHeight}px`);
  else restoreStyleProperty(root, BOTTOM_STACK, before.bottomStack);

  // Multiple simultaneous bottom bars (cookie banner, compare tray, mobile sticky ATC) split the
  // 60dvh budget so all remain usable on short viewports (D171).
  const activeBars =
    (bannerHeight > 0 ? 1 : 0) + (trayHeight > 0 ? 1 : 0) + (atcHeight > 0 ? 1 : 0);
  if (activeBars >= 3) root.style.setProperty(BOTTOM_BAR_MAX, "20dvh");
  else if (activeBars === 2) root.style.setProperty(BOTTOM_BAR_MAX, "30dvh");
  else restoreStyleProperty(root, BOTTOM_BAR_MAX, before.bottomBarMax);

  if (stackChanged) emitStack();
}

/** Reserves space at the bottom edge of the viewport for a fixed bar or corner popup. */
function reserveSpaceFor(element: HTMLElement, kind: BottomBarKind = "banner"): () => void {
  entries.set(element, kind);
  apply();

  const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(apply);
  observer?.observe(element);

  return () => {
    observer?.disconnect();
    entries.delete(element);
    if (kind === "banner" || kind === "tray" || kind === "atc")
      element.style.removeProperty(BAR_OFFSET);
    apply();
  };
}

function subscribeBottomStack(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getBottomStackHeight(): number {
  return stackHeight;
}

function getBottomStackServerHeight(): number {
  return 0;
}

export {
  getBottomStackHeight,
  getBottomStackServerHeight,
  reserveSpaceFor,
  subscribeBottomStack,
  type BottomBarKind,
};
