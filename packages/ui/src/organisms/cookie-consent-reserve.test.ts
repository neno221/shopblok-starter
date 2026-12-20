import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getBottomStackHeight,
  getBottomStackServerHeight,
  reserveSpaceFor,
  subscribeBottomStack,
} from "./cookie-consent-reserve";

function box(height: number): DOMRect {
  return {
    height,
    width: 640,
    top: 0,
    left: 0,
    right: 640,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  };
}

describe("cookie-consent-reserve bottom stack", () => {
  const created: HTMLElement[] = [];

  function makeEl(height: number): HTMLElement {
    const el = document.createElement("div");
    vi.spyOn(el, "getBoundingClientRect").mockImplementation(() => box(height));
    document.body.append(el);
    created.push(el);
    return el;
  }

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", undefined);
  });

  afterEach(() => {
    for (const el of created.splice(0)) el.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stacks banner at offset 0 and tray above banner, sums stack height, and sets 30dvh cap only when >=2 bar kinds active", () => {
    const root = document.documentElement;
    const listener = vi.fn();
    const unsub = subscribeBottomStack(listener);

    expect(getBottomStackServerHeight()).toBe(0);
    expect(getBottomStackHeight()).toBe(0);

    const banner = makeEl(120);
    const releaseBanner = reserveSpaceFor(banner, "banner");

    expect(banner.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("120px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("120px");
    expect(root.style.getPropertyValue("scroll-padding-block-end")).toBe("120px");
    expect(getBottomStackHeight()).toBe(120);
    expect(listener).toHaveBeenCalledTimes(1);

    const tray = makeEl(100);
    const releaseTray = reserveSpaceFor(tray, "tray");

    expect(banner.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("120px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("220px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("30dvh");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("220px");
    expect(getBottomStackHeight()).toBe(220);

    const popup = makeEl(140);
    const releasePopup = reserveSpaceFor(popup, "popup");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("360px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("220px");

    // Releasing banner drops tray offset back to 0px and restores 60dvh default (removes --bottom-bar-max).
    releaseBanner();
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("100px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("240px");
    expect(getBottomStackHeight()).toBe(100);

    releasePopup();
    expect(root.style.getPropertyValue("padding-block-end")).toBe("100px");

    releaseTray();
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("");
    expect(root.style.getPropertyValue("scroll-padding-block-end")).toBe("");
    expect(getBottomStackHeight()).toBe(0);
    unsub();
  });

  it("takes max height per bar kind across duplicate banners and restores pre-existing root styles on release", () => {
    const root = document.documentElement;
    root.style.setProperty("padding-block-end", "16px");
    root.style.setProperty("--bottom-bar-max", "55dvh");

    const tall = makeEl(250);
    const short = makeEl(100);
    const r1 = reserveSpaceFor(tall, "banner");
    const r2 = reserveSpaceFor(short, "banner");

    // Only one kind active -> keeps pre-existing --bottom-bar-max and uses tallest banner (250px).
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("250px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("55dvh");

    const tray = makeEl(80);
    const r3 = reserveSpaceFor(tray, "tray");
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("250px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("30dvh");

    r1();
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("100px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("180px");

    r3();
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("55dvh");

    r2();
    expect(root.style.getPropertyValue("padding-block-end")).toBe("16px");

    root.style.removeProperty("padding-block-end");
    root.style.removeProperty("--bottom-bar-max");
  });

  it("prunes disconnected elements from entries so uncleaned mounts do not leak or contribute height", () => {
    const root = document.documentElement;
    const staleBanner = makeEl(120);
    // Intentionally do not call the returned cleanup callback to simulate an unmounted node.
    reserveSpaceFor(staleBanner, "banner");
    expect(getBottomStackHeight()).toBe(120);

    staleBanner.remove();
    const tray = makeEl(80);
    const releaseTray = reserveSpaceFor(tray, "tray");
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(getBottomStackHeight()).toBe(80);
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("");

    // Re-attaching the previously pruned element must not resurrect its reservation.
    document.body.append(staleBanner);
    releaseTray();
    expect(getBottomStackHeight()).toBe(0);
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("");
  });

  it("stacks banner -> tray -> atc and caps each bar at 20dvh when all three are active", () => {
    const root = document.documentElement;
    const banner = makeEl(100);
    const tray = makeEl(80);
    const atc = makeEl(72);

    const releaseBanner = reserveSpaceFor(banner, "banner");
    const releaseTray = reserveSpaceFor(tray, "tray");
    const releaseAtc = reserveSpaceFor(atc, "atc");

    expect(banner.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(tray.style.getPropertyValue("--bar-offset")).toBe("100px");
    expect(atc.style.getPropertyValue("--bar-offset")).toBe("180px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("252px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("20dvh");
    expect(root.style.getPropertyValue("padding-block-end")).toBe("252px");

    releaseTray();
    expect(atc.style.getPropertyValue("--bar-offset")).toBe("100px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("172px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("30dvh");

    releaseBanner();
    expect(atc.style.getPropertyValue("--bar-offset")).toBe("0px");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("72px");
    expect(root.style.getPropertyValue("--bottom-bar-max")).toBe("");

    releaseAtc();
    expect(atc.style.getPropertyValue("--bar-offset")).toBe("");
    expect(root.style.getPropertyValue("--bottom-stack")).toBe("");
    expect(getBottomStackHeight()).toBe(0);
  });
});
