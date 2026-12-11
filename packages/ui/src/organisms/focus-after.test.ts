import { afterEach, describe, expect, it, vi } from "vitest";
import { focusAfter } from "./focus-after";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("focusAfter (GAP-05)", () => {
  it("focuses the first following tabbable control and ignores preceding or nested controls", () => {
    document.body.innerHTML = `
      <button id="before">Before</button>
      <section id="from">
        <button id="inside-1">Inside 1</button>
        <a href="/inside" id="inside-2">Inside 2</a>
      </section>
      <a id="anchor-without-href">Not focusable</a>
      <button id="first-after">First after</button>
      <button id="second-after">Second after</button>`;

    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(true);
    expect(document.activeElement?.id).toBe("first-after");
  });

  it("skips elements inside disabled fieldsets (including nested fieldsets), honoring only the outermost first legend", () => {
    document.body.innerHTML = `
      <section id="from"><button id="inside">Inside</button></section>
      <fieldset disabled>
        <fieldset>
          <legend><button id="nested-legend-btn">Still disabled by outer fieldset</button></legend>
          <input id="nested-input" type="text" />
        </fieldset>
      </fieldset>
      <fieldset disabled>
        <legend><span><button id="outer-first-legend-btn">Enabled in outer first legend</button></span></legend>
      </fieldset>
      <button id="fallback">Fallback</button>`;

    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(true);
    expect(document.activeElement?.id).toBe("outer-first-legend-btn");
  });

  it("skips elements hidden by checkVisibility() and focuses visible links or tabindex=0 elements", () => {
    document.body.innerHTML = `
      <section id="from"><button id="inside">Inside</button></section>
      <button id="invisible">Hidden via CSS</button>
      <a href="/info" id="visible-link">More info</a>
      <div id="custom-focusable" tabindex="0">Focusable div</div>`;

    const invisible = document.getElementById("invisible") as HTMLElement;
    const link = document.getElementById("visible-link") as HTMLElement;
    const custom = document.getElementById("custom-focusable") as HTMLElement;
    vi.spyOn(invisible, "checkVisibility").mockReturnValue(false);
    vi.spyOn(link, "checkVisibility").mockReturnValue(true);

    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(true);
    expect(document.activeElement?.id).toBe("visible-link");

    // When the link is also invisible, moves on to tabindex="0".
    vi.spyOn(link, "checkVisibility").mockReturnValue(false);
    vi.spyOn(custom, "checkVisibility").mockReturnValue(true);

    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(true);
    expect(document.activeElement?.id).toBe("custom-focusable");
  });

  it("falls back to getClientRects() when checkVisibility is unavailable", () => {
    document.body.innerHTML = `
      <section id="from"><button id="inside">Inside</button></section>
      <button id="zero-rect">No layout box</button>
      <button id="has-rect">Has layout box</button>`;

    const zeroRect = document.getElementById("zero-rect") as HTMLElement;
    const hasRect = document.getElementById("has-rect") as HTMLElement;
    Object.defineProperty(zeroRect, "checkVisibility", { value: undefined, configurable: true });
    Object.defineProperty(hasRect, "checkVisibility", { value: undefined, configurable: true });
    vi.spyOn(zeroRect, "getClientRects").mockReturnValue([] as unknown as DOMRectList);
    vi.spyOn(hasRect, "getClientRects").mockReturnValue([
      { width: 80, height: 44 },
    ] as unknown as DOMRectList);

    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(true);
    expect(document.activeElement?.id).toBe("has-rect");
  });

  it("returns false without moving focus when no following tabbable element exists", () => {
    document.body.innerHTML = `
      <button id="before">Before</button>
      <section id="from"><button id="inside">Inside</button></section>
      <button disabled>Disabled</button>
      <div inert><button>Inert</button></div>
      <div hidden><button>Hidden</button></div>
      <button tabindex="-1">Negative tabindex</button>`;

    const before = document.getElementById("before") as HTMLElement;
    before.focus();
    expect(focusAfter(document.getElementById("from") as HTMLElement)).toBe(false);
    expect(document.activeElement).toBe(before);
  });
});
