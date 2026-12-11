// Ours (M9 T136, LOG-19). An uncontrolled `<Input>` whose DOM `value` follows `defaultValue`
// whenever the prop itself changes, while keeping parent forms Server Components, preserving SSR
// `value="..."` markup, keeping pre-hydration typing intact, and leaving in-progress edits and
// focus undisturbed across unrelated rerenders.
"use client";

import { Input } from "@shopblok/ui/atoms/input";
import { useCallback, useEffect, useRef } from "react";
import type * as React from "react";

type SyncedInputProps = Omit<React.ComponentProps<typeof Input>, "defaultValue"> & {
  defaultValue: string;
};

function SyncedInput({ defaultValue, ref, ...props }: SyncedInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const previous = useRef(defaultValue);
  const assignRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref != null) ref.current = node;
    },
    [ref],
  );
  useEffect(() => {
    if (previous.current !== defaultValue) {
      previous.current = defaultValue;
      if (inputRef.current !== null && inputRef.current.value !== defaultValue) {
        inputRef.current.value = defaultValue;
      }
    }
  }, [defaultValue]);
  return <Input ref={assignRef} defaultValue={defaultValue} {...props} />;
}

export { SyncedInput };
export type { SyncedInputProps };
