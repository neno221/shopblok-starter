import { afterEach, describe, expect, it, vi } from "vitest";
import { focusAfter } from "./focus-after";

function makeVisible<T extends HTMLElement>(el: T): T {
  vi.spyOn(el as HTMLElement, "getClientRects").mockReturnValue([
    new DOMRect(0, 0, 100, 44),
  ] as unknown as DOMRectList);
  Object.defineProperty(el, "checkVisibility", {
    configurable: true,
    value: () => true,
  });
  return el;
}

describe("focusAfter", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("focuses the first following tabbable element outside `from`", () => {
    const from = document.createElement("div");
    const inside = makeVisible(document.createElement("button"));
    from.append(inside);

    const disabled = makeVisible(document.createElement("button"));
    disabled.disabled = true;

    const next = makeVisible(document.createElement("button"));
    document.body.append(from, disabled, next);

    expect(focusAfter(from)).toBe(true);
    expect(document.activeElement).toBe(next);
  });

  it("falls back to the last preceding tabbable element when none follows `from`", () => {
    const first = makeVisible(document.createElement("button"));
    const second = makeVisible(document.createElement("a"));
    second.href = "/us/store";
    const from = document.createElement("div");
    const inside = makeVisible(document.createElement("button"));
    from.append(inside);
    document.body.append(first, second, from);

    expect(focusAfter(from)).toBe(true);
    expect(document.activeElement).toBe(second);
  });

  it("falls back to #main when no following or preceding tabbable elements exist", () => {
    const main = document.createElement("main");
    main.id = "main";
    main.tabIndex = -1;
    const from = document.createElement("div");
    const inside = makeVisible(document.createElement("button"));
    from.append(inside);
    document.body.append(main, from);

    expect(focusAfter(from)).toBe(true);
    expect(document.activeElement).toBe(main);
  });

  it("returns false when there is no tabbable element and no #main", () => {
    const from = document.createElement("div");
    const inside = makeVisible(document.createElement("button"));
    from.append(inside);
    document.body.append(from);

    expect(focusAfter(from)).toBe(false);
  });
});
