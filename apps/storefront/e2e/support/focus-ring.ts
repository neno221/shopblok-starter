import type { Locator } from "@playwright/test";

export type Rgba = [number, number, number, number];

/** What the focused element shows and what it is measured against, with their contrast ratio. */
export type FocusIndicator = {
  /** `outline` (drawn outside the element), `ring` (box-shadow focus ring), or `border` (a field's own edge). */
  kind: "outline" | "ring" | "border";
  color: string;
  width: number;
  background: string;
  ratio: number;
};

export type BoxShadowRing = {
  color: Rgba;
  width: number;
};

export type FocusStyleSample = {
  outlineStyle: string;
  outlineWidth: number;
  outlineColor: string;
  boxShadow: string;
  borderTopWidth: number;
  borderTopColor: string;
  insideBackground: Rgba;
  outsideBackground: Rgba;
};

/** Parses `rgb(...)` / `rgba(...)` (comma- or space-separated) into `[r, g, b, a]`. */
export function parseRgba(value: string): Rgba {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "transparent") return [0, 0, 0, 0];
  const parts = trimmed.match(/[\d.]+/g)?.map(Number) ?? [];
  if (parts.length < 3) return [0, 0, 0, 0];
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

export function blendOver(top: Rgba, under: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as Rgba;
}

export function relativeLuminance([r, g, b]: Rgba): number {
  return [r, g, b]
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
}

export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

export function formatRgb(color: Rgba): string {
  return `rgb(${color.slice(0, 3).map(Math.round).join(", ")})`;
}

/** Splits a CSS `box-shadow` value into top-level comma-separated shadow layers. */
function splitShadowLayers(boxShadow: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < boxShadow.length; i += 1) {
    const ch = boxShadow[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      layers.push(boxShadow.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = boxShadow.slice(start).trim();
  if (tail !== "") layers.push(tail);
  return layers;
}

/**
 * Extracts a Tailwind-style solid spread focus ring from a computed `box-shadow` string
 * (non-inset, zero offset and blur, spread >= 2 px, non-transparent `rgb(...)` / `rgba(...)`).
 * When multiple ring layers are present (for example ring offset + outer ring), returns the
 * outermost visible ring (largest spread).
 */
export function parseBoxShadowRing(boxShadow: string): BoxShadowRing | null {
  const trimmed = boxShadow.trim();
  if (trimmed === "" || trimmed === "none") return null;

  let best: BoxShadowRing | null = null;
  for (const layer of splitShadowLayers(trimmed)) {
    if (/\binset\b/i.test(layer)) continue;
    const colorMatch = /rgba?\([^)]*\)/i.exec(layer);
    if (colorMatch === null) continue;
    const color = parseRgba(colorMatch[0]);
    if (color[3] <= 0) continue;

    const rest = layer.replace(colorMatch[0], " ").trim();
    const lengths = [...rest.matchAll(/-?[\d.]+(?:px)?/g)].map((m) => parseFloat(m[0]));
    if (lengths.length < 4) continue;
    const [offsetX, offsetY, blur, spread] = lengths;
    if (
      offsetX !== 0 ||
      offsetY !== 0 ||
      blur !== 0 ||
      spread === undefined ||
      !Number.isFinite(spread) ||
      spread < 2
    ) {
      continue;
    }
    if (best === null || spread > best.width) {
      best = { color, width: spread };
    }
  }
  return best;
}

/** Resolves the focus indicator and its contrast ratio against the surrounding surface. */
export function resolveFocusIndicator(sample: FocusStyleSample): FocusIndicator {
  const outlineColor = parseRgba(sample.outlineColor);
  if (sample.outlineStyle !== "none" && sample.outlineWidth > 0 && outlineColor[3] > 0) {
    const background = sample.outsideBackground;
    const color = blendOver(outlineColor, background);
    return {
      kind: "outline",
      color: formatRgb(color),
      width: sample.outlineWidth,
      background: formatRgb(background),
      ratio: contrastRatio(color, background),
    };
  }

  const ring = parseBoxShadowRing(sample.boxShadow);
  if (ring !== null) {
    const background = sample.outsideBackground;
    const color = blendOver(ring.color, background);
    return {
      kind: "ring",
      color: formatRgb(color),
      width: ring.width,
      background: formatRgb(background),
      ratio: contrastRatio(color, background),
    };
  }

  const inside = sample.insideBackground;
  const outside = sample.outsideBackground;
  const color = blendOver(parseRgba(sample.borderTopColor), outside);
  const insideRatio = contrastRatio(color, inside);
  const outsideRatio = contrastRatio(color, outside);
  const [ratio, background] =
    insideRatio <= outsideRatio ? [insideRatio, inside] : [outsideRatio, outside];
  return {
    kind: "border",
    color: formatRgb(color),
    width: sample.borderTopWidth,
    background: formatRgb(background),
    ratio,
  };
}

/**
 * The focus indicator of `target`'s element, which must have focus (T90, D108): its outline when
 * it draws one, else its Tailwind `box-shadow` focus ring (spread >= 2 px), else its border; and
 * the contrast of that colour with what lies behind it (WCAG 2.4.13 and 1.4.11 ask 3:1). An
 * outline or box-shadow ring is measured against the nearest opaque background around the element,
 * a border against the element's own background and the one around it, whichever is closer. axe
 * has no rule for a focus ring's colour, so this is the check that a theme colour too light for
 * its background fails. `card` names an ancestor that draws the ring for an input hidden inside it
 * (the variant picker's card).
 */
export async function focusIndicator(target: Locator, card?: string): Promise<FocusIndicator> {
  const sample = await target.evaluate(async (element, card) => {
    if (document.activeElement !== element) throw new Error("the element does not have focus");
    const ringOwner = card ? (element.closest(card) as HTMLElement | null) : element;
    if (ringOwner === null) throw new Error(`no ${card} around the focused element`);
    // Payload's fields fade their border in (a CSS transition): measure the colour it ends at.
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    type Tuple = [number, number, number, number];
    const parse = (value: string): Tuple => {
      const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
    };
    const over = (top: Tuple, under: Tuple): Tuple => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1) as Tuple;
    };
    /** The colour behind `from`: its backgrounds and its ancestors', blended down to white. */
    const behind = (from: Element | null): Tuple => {
      const layers: Tuple[] = [];
      for (let node = from; node !== null; node = node.parentElement) {
        const colour = parse(getComputedStyle(node).backgroundColor);
        if (colour[3] > 0) layers.push(colour);
        if (colour[3] >= 1) break;
      }
      return layers.reduceRight<Tuple>((under, top) => over(top, under), [255, 255, 255, 1]);
    };
    const style = getComputedStyle(ringOwner);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
      borderTopWidth: parseFloat(style.borderTopWidth),
      borderTopColor: style.borderTopColor,
      insideBackground: behind(ringOwner),
      outsideBackground: behind(ringOwner.parentElement),
    };
  }, card);

  return resolveFocusIndicator(sample);
}
