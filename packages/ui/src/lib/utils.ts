import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// M9 T139 (DEP-03): replace `cn@0.4.0` (which had no conflict resolution) with pinned `clsx` +
// `tailwind-merge` v3 configured for Shopblok's custom Tailwind v4 theme tokens (`tokens.css`):
// - `--text-2xs` -> `text-2xs` (font size, must not collide with `text-*` color classes)
// - `--container-page` / `--container-prose` -> `max-w-page` / `max-w-prose`
// - `--ease-standard` -> `ease-standard`
// - `--z-*` / `--duration-*` CSS-variable shorthands (`z-(--z-popover)`, `duration-(--duration-base)`)
//   are natively recognized by Tailwind v4 `isArbitraryVariable` in `tailwind-merge` v3.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["2xs"],
      container: ["page", "prose"],
      ease: ["standard"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
