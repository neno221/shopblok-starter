// Ours (M9 T136, LOG-19). An uncontrolled `<Input>` whose DOM `value` follows `defaultValue`
// whenever the prop itself changes, while keeping parent forms Server Components, preserving SSR
// `value="..."` markup, keeping pre-hydration typing intact, and leaving in-progress edits and
// focus undisturbed across unrelated rerenders.
"use client";

import { Input } from "@shopblok/ui/atoms/input";
import { useEffect, useRef } from "react";
import type * as React from "react";

type SyncedInputProps = Omit<React.ComponentProps<typeof Input>, "defaultValue"> & {
  defaultValue: string;
};

function SyncedInput({ defaultValue, ...props }: SyncedInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const previous = useRef(defaultValue);
  useEffect(() => {
    if (previous.current !== defaultValue) {
      previous.current = defaultValue;
      if (ref.current !== null && ref.current.value !== defaultValue) {
        ref.current.value = defaultValue;
      }
    }
  }, [defaultValue]);
  return <Input ref={ref} defaultValue={defaultValue} {...props} />;
}

export { SyncedInput };
export type { SyncedInputProps };
