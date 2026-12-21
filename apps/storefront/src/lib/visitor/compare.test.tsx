// @vitest-environment happy-dom
import type { CompareItem } from "@shopblok/registry/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCompareItems,
  compareStorageKey,
  getCompareItems,
  getCompareServerSnapshot,
  isStoredCompareItem,
  MAX_COMPARE,
  removeCompareItem,
  resetCompareStore,
  subscribeCompare,
  toggleCompareItem,
  useCompareList,
} from "./compare";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function item(n: number): CompareItem {
  return {
    id: `prod_${n}`,
    title: `Product ${n}`,
    href: `/en/products/product-${n}`,
    image: { src: `/media/p-${n}.jpg`, alt: `Product ${n}`, width: 600, height: 800 },
  };
}

describe("visitor compare store (T123)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCompareStore();
  });

  it("stores up to MAX_COMPARE items per market in insertion order and enforces full cap", () => {
    expect(getCompareServerSnapshot()).toEqual([]);

    for (let i = 1; i <= MAX_COMPARE; i += 1) {
      expect(toggleCompareItem("en-us", item(i))).toEqual({
        ok: true,
        action: "added",
        count: i,
      });
    }

    expect(getCompareItems("en-us").map((x) => x.id)).toEqual([
      "prod_1",
      "prod_2",
      "prod_3",
      "prod_4",
    ]);
    expect(getCompareItems("el-cy")).toEqual([]);

    // 5th product is refused cleanly.
    expect(toggleCompareItem("en-us", item(5))).toEqual({
      ok: false,
      reason: "full",
      count: MAX_COMPARE,
    });
    expect(getCompareItems("en-us")).toHaveLength(MAX_COMPARE);

    // Toggling an existing item removes it.
    expect(toggleCompareItem("en-us", item(2))).toEqual({
      ok: true,
      action: "removed",
      count: 3,
    });
    expect(getCompareItems("en-us").map((x) => x.id)).toEqual(["prod_1", "prod_3", "prod_4"]);
  });

  it("returns cached snapshot reference until list changes and syncs via storage events", () => {
    toggleCompareItem("en-us", item(1));
    expect(getCompareItems("en-us")).toBe(getCompareItems("en-us"));

    const listener = vi.fn();
    const unsub = subscribeCompare(listener);

    removeCompareItem("en-us", "prod_1");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getCompareItems("en-us")).toEqual([]);

    // Simulate external tab write via storage event.
    window.localStorage.setItem(compareStorageKey("en-us"), JSON.stringify([item(7), item(8)]));
    window.dispatchEvent(new StorageEvent("storage", { key: compareStorageKey("en-us") }));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getCompareItems("en-us").map((x) => x.id)).toEqual(["prod_7", "prod_8"]);

    clearCompareItems("en-us");
    expect(getCompareItems("en-us")).toEqual([]);
    unsub();
  });

  it("validates stored items and drops malformed or unsafe entries", () => {
    expect(isStoredCompareItem(item(1))).toBe(true);
    expect(isStoredCompareItem({ ...item(1), href: "javascript:alert(1)" })).toBe(false);
    expect(isStoredCompareItem({ ...item(1), href: "//evil.example/x" })).toBe(false);
    for (const badHref of [
      "/\\evil.example",
      "/%2f/evil",
      "/%5cevil",
      "/us/products/x\n",
      "/us/products/x y",
      "/us/products/x\u0000",
    ]) {
      expect(isStoredCompareItem({ ...item(1), href: badHref }), badHref).toBe(false);
    }
    for (const badSrc of [
      "javascript:x",
      "data:image/svg+xml,<svg onload=alert(1)/>",
      "/\\evil.example/a.png",
      "/%2f/evil.png",
      "https://evil.example/a.png bad",
      "https://evil.example/a.png\n",
      "data:image/png;base64,not valid!@#",
      "https://",
    ]) {
      expect(
        isStoredCompareItem({
          ...item(1),
          image: { src: badSrc, alt: "bad", width: 600, height: 800 },
        }),
        badSrc,
      ).toBe(false);
    }
    expect(
      isStoredCompareItem({
        ...item(1),
        image: {
          src: "https://cdn.example.com/media/p-1.jpg",
          alt: "remote",
          width: 600,
          height: 800,
        },
      }),
    ).toBe(true);
    expect(
      isStoredCompareItem({
        ...item(1),
        image: {
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4/vQJAAVnArFjlSldAAAAAElFTkSuQmCC",
          alt: "placeholder",
          width: 600,
          height: 800,
        },
      }),
    ).toBe(true);

    window.localStorage.setItem(
      compareStorageKey("en-us"),
      JSON.stringify([
        item(1),
        { ...item(2), href: "javascript:x" },
        item(1), // duplicate id
        42,
        item(3),
      ]),
    );
    resetCompareStore();
    expect(getCompareItems("en-us").map((x) => x.id)).toEqual(["prod_1", "prod_3"]);

    window.localStorage.setItem(compareStorageKey("el-cy"), "{broken-json");
    resetCompareStore();
    expect(getCompareItems("el-cy")).toEqual([]);
  });

  it("updates reactive consumers via useCompareList", () => {
    const snapshots: string[][] = [];
    function Probe() {
      const list = useCompareList("en-us");
      snapshots.push(list.map((x) => x.id));
      return null;
    }

    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => {
      root.render(<Probe />);
    });
    expect(snapshots.at(-1)).toEqual([]);

    act(() => {
      toggleCompareItem("en-us", item(1));
    });
    expect(snapshots.at(-1)).toEqual(["prod_1"]);

    act(() => {
      root.unmount();
    });
  });
});

describe("an own-domain market's link (bug audit 2026-12-19, H17)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetCompareStore();
  });

  it("keeps an https href through a toggle and a re-read", () => {
    const own = { ...item(1), href: "https://shop.example/products/product-1" };
    expect(toggleCompareItem("de-de", own)).toEqual({ ok: true, action: "added", count: 1 });
    resetCompareStore();
    expect(getCompareItems("de-de")).toEqual([own]);
  });

  it("still refuses every other absolute href", () => {
    for (const href of [
      "http://shop.example/products/tee",
      "javascript:alert(1)",
      "//shop.example/products/tee",
      "data:text/html,x",
      "data:image/png;base64,iVBORw0KGgo=",
      "https://",
    ])
      expect(isStoredCompareItem({ ...item(1), href }), href).toBe(false);
  });
});
