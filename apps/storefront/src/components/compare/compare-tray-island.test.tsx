// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { act, Suspense } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCompareItems, resetCompareStore, toggleCompareItem } from "../../lib/visitor/compare";
import { CompareTrayIsland } from "./compare-tray-island";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let currentPath = "/en/products";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
}));

vi.mock("next/dynamic", async () => {
  const { lazy } = await import("react");
  return {
    default: (load: Parameters<typeof lazy>[0]) => lazy(load),
  };
});

const copy = catalogs.en.organisms.compareTray;

function item(n: number): CompareItem {
  return {
    id: `prod_${n}`,
    title: `Product ${n}`,
    href: `/en/products/product-${n}`,
    image: { src: `/media/p-${n}.jpg`, alt: `Product ${n}`, width: 600, height: 800 },
  };
}

async function waitForSlot(host: HTMLElement, slot: string): Promise<HTMLElement> {
  let found: HTMLElement | null = null;
  await vi.waitFor(
    () => {
      found = host.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
      expect(found).not.toBeNull();
    },
    { timeout: 3000, interval: 15 },
  );
  return found!;
}

describe("CompareTrayIsland", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    currentPath = "/en/products";
    window.localStorage.clear();
    resetCompareStore();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("renders nothing when compare list is empty", () => {
    act(() => {
      root.render(
        <Suspense fallback={null}>
          <CompareTrayIsland market="en-us" locale="en" comparePath="/en/compare" copy={copy} />
        </Suspense>,
      );
    });
    expect(host.firstChild).toBeNull();
  });

  it("renders CompareTray with items, builds ?ids= href, hides on /compare, and handles remove/clear", async () => {
    toggleCompareItem("en-us", item(1));
    toggleCompareItem("en-us", item(2));

    act(() => {
      root.render(
        <Suspense fallback={null}>
          <CompareTrayIsland market="en-us" locale="en" comparePath="/en/compare" copy={copy} />
        </Suspense>,
      );
    });

    const compareLink = (await waitForSlot(host, "compare-tray-compare")) as HTMLAnchorElement;
    expect(compareLink.getAttribute("href")).toBe("/en/compare?ids=prod_1,prod_2");

    // Hides on /compare route.
    currentPath = "/en/compare";
    act(() => {
      root.render(
        <Suspense fallback={null}>
          <CompareTrayIsland market="en-us" locale="en" comparePath="/en/compare" copy={copy} />
        </Suspense>,
      );
    });
    expect(host.querySelector("[data-slot=compare-tray]")).toBeNull();

    // Shows again on listing and supports remove / clear.
    currentPath = "/en/products";
    act(() => {
      root.render(
        <Suspense fallback={null}>
          <CompareTrayIsland market="en-us" locale="en" comparePath="/en/compare" copy={copy} />
        </Suspense>,
      );
    });
    await waitForSlot(host, "compare-tray");

    const removeBtn = Array.from(host.querySelectorAll("button")).find(
      (btn) =>
        btn.textContent?.includes("Product 1") ||
        btn.getAttribute("aria-label")?.includes("Product 1"),
    );
    expect(removeBtn).toBeDefined();
    act(() => {
      removeBtn!.click();
    });
    expect(getCompareItems("en-us").map((x) => x.id)).toEqual(["prod_2"]);

    act(() => {
      host.querySelector<HTMLButtonElement>("[data-slot=compare-tray-clear]")!.click();
    });
    expect(getCompareItems("en-us")).toEqual([]);
  });
});
