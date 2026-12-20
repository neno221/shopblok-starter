import { describe, expect, it } from "vitest";
import { parseBoxShadowRing, resolveFocusIndicator, type Rgba } from "./focus-ring";

const WHITE: Rgba = [255, 255, 255, 1];
const MUTED: Rgba = [245, 245, 245, 1];
const BLACK: Rgba = [0, 0, 0, 1];

describe("parseBoxShadowRing", () => {
  it("parses a single Tailwind focus ring shadow", () => {
    expect(parseBoxShadowRing("rgb(142, 142, 142) 0px 0px 0px 3px")).toEqual({
      color: [142, 142, 142, 1],
      width: 3,
    });
  });

  it("extracts the visible spread ring from multi-layer Tailwind v4 box-shadows", () => {
    const shadow =
      "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(142, 142, 142) 0px 0px 0px 3px";
    expect(parseBoxShadowRing(shadow)).toEqual({
      color: [142, 142, 142, 1],
      width: 3,
    });
  });

  it("picks the outermost ring when ring-offset and ring layers are both present", () => {
    const shadow = "rgb(255, 255, 255) 0px 0px 0px 2px, rgb(9, 9, 11) 0px 0px 0px 5px";
    expect(parseBoxShadowRing(shadow)).toEqual({
      color: [9, 9, 11, 1],
      width: 5,
    });
  });

  it("supports length-first syntax as well as Chromium color-first syntax", () => {
    expect(parseBoxShadowRing("0px 0px 0px 3px rgba(24, 24, 27, 1)")).toEqual({
      color: [24, 24, 27, 1],
      width: 3,
    });
  });

  it("ignores none, inset shadows, blurred drop shadows, transparent shadows, and rings < 2px", () => {
    expect(parseBoxShadowRing("none")).toBeNull();
    expect(parseBoxShadowRing("inset rgb(0, 0, 0) 0px 0px 0px 3px")).toBeNull();
    expect(parseBoxShadowRing("rgba(0, 0, 0, 0.2) 0px 4px 12px 2px")).toBeNull();
    expect(parseBoxShadowRing("rgba(0, 0, 0, 0) 0px 0px 0px 3px")).toBeNull();
    expect(parseBoxShadowRing("rgb(0, 0, 0) 0px 0px 0px 1px")).toBeNull();
  });
});

describe("resolveFocusIndicator", () => {
  it("returns outline when a visible non-transparent outline is drawn", () => {
    const indicator = resolveFocusIndicator({
      outlineStyle: "solid",
      outlineWidth: 2,
      outlineColor: "rgb(53, 122, 243)",
      boxShadow: "rgb(142, 142, 142) 0px 0px 0px 3px",
      borderTopWidth: 1,
      borderTopColor: "rgb(229, 229, 229)",
      insideBackground: WHITE,
      outsideBackground: WHITE,
    });
    expect(indicator.kind).toBe("outline");
    expect(indicator.width).toBe(2);
    expect(indicator.ratio).toBeGreaterThanOrEqual(3);
  });

  it("inspects box-shadow focus rings when outline is hidden or transparent", () => {
    for (const [surfaceName, background] of [
      ["default", WHITE],
      ["muted", MUTED],
      ["inverse", BLACK],
    ] as const) {
      const indicator = resolveFocusIndicator({
        outlineStyle: "solid",
        outlineWidth: 2,
        outlineColor: "rgba(0, 0, 0, 0)",
        boxShadow:
          "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(142, 142, 142) 0px 0px 0px 3px, rgba(0, 0, 0, 0) 0px 0px 0px 0px",
        borderTopWidth: 1,
        borderTopColor: "rgb(229, 229, 229)",
        insideBackground: background,
        outsideBackground: background,
      });
      expect(indicator.kind, surfaceName).toBe("ring");
      expect(indicator.width, surfaceName).toBe(3);
      expect(indicator.ratio, surfaceName).toBeGreaterThanOrEqual(3);
    }
  });

  it("falls back to border when neither outline nor box-shadow ring is present", () => {
    const indicator = resolveFocusIndicator({
      outlineStyle: "none",
      outlineWidth: 0,
      outlineColor: "rgb(0, 0, 0)",
      boxShadow: "none",
      borderTopWidth: 1,
      borderTopColor: "rgb(53, 122, 243)",
      insideBackground: WHITE,
      outsideBackground: WHITE,
    });
    expect(indicator.kind).toBe("border");
    expect(indicator.width).toBe(1);
    expect(indicator.ratio).toBeGreaterThanOrEqual(3);
  });
});
