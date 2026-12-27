// Vendored from shadcn/ui (`shadcn add slider`, CLI 4.21.4, style base-vega), 2026-10-17. MIT, see
// packages/ui/NOTICE.md. Edited for shadcn/ui base-nova (and SETUP.md "Primitives (T31)"): uses
// `thumbAlignment="center"` by default so the active indicator and thumbs render immediately on
// SSR and first paint without waiting for Base UI's `edge` measurement (`visibility: hidden`); the
// thumb keeps its 12 px (`size-3`) Nova look with `z-1` above the `z-0` track (so Base UI's inline
// `z-index: 2` still lifts the active thumb) and a 44 × 44 hit area (`after:-inset-[17px]`: 10 px
// padding box + 34 px = 44 px, D32), and the control is 44 px across, so the track is a target too;
// the thumb is `bg-background` with `border-ring`, `shadow-xs`, and Nova `ring-ring/50` when its
// input has keyboard focus (`has-[:focus-visible]:ring-3`); the orientation variants are
// `data-[orientation=…]`; every thumb's name is the required `getThumbLabel`, and its spoken value
// is the formatted number alone; a single number (`value={50}`) draws one thumb. Base UI reads the
// reading direction from its `DirectionProvider`. A client component because Base UI's slider keeps
// state and handles pointer and keyboard events, and `getThumbLabel` is a function prop.
"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "@shopblok/ui/lib/utils";

type SliderProps = SliderPrimitive.Root.Props & {
  /** Each thumb's accessible name by its index ("Minimum price", "Maximum price"), in the page's language. */
  getThumbLabel: (index: number) => string;
};

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  getThumbLabel,
  ...props
}: SliderProps) {
  const _values = Array.isArray(value)
    ? value
    : value !== undefined
      ? [value]
      : Array.isArray(defaultValue)
        ? defaultValue
        : defaultValue !== undefined
          ? [defaultValue]
          : [min, max];

  return (
    <SliderPrimitive.Root
      className={cn(
        "data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className,
      )}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="center"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=horizontal]:min-h-11 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:min-w-11 data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative z-0 grow overflow-hidden rounded-full bg-muted select-none data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="bg-primary select-none data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            index={index}
            getAriaLabel={getThumbLabel}
            getAriaValueText={(formattedValue) => formattedValue}
            className="z-1 block size-3 shrink-0 rounded-full border border-ring bg-background shadow-xs ring-ring/50 transition-[color,box-shadow] select-none after:absolute after:-inset-[17px] after:content-[''] hover:ring-3 has-[:focus-visible]:ring-3 data-disabled:pointer-events-none"
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
export type { SliderProps };
