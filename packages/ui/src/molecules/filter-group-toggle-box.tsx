// Ours (T84, SETUP.md "Listing variants (T84)"): the native box in a pill of the `chips` layout
// (`ToggleFilters`), following the applied state (audit H25). The box is uncontrolled, so it works
// and submits before the page has JavaScript (D100) and a tick made then stays; when
// `defaultChecked` changes after mount, an effect sets `checked`, as SortSelect's select does. It is
// not remounted with a key: the box a reader has just ticked and sent with Enter is one whose
// applied state changes, and remounting it would drop their focus. A client component: it has an
// effect.
"use client";

import { useEffect, useRef } from "react";

type FilterToggleBoxProps = {
  /** The form field: the facet's id. */
  name: string;
  value: string;
  /** Whether the option is applied: how the box starts, and what it follows. */
  defaultChecked: boolean;
  disabled: boolean;
};

function FilterToggleBox({ name, value, defaultChecked, disabled }: FilterToggleBoxProps) {
  const box = useRef<HTMLInputElement>(null);
  const previous = useRef(defaultChecked);
  useEffect(() => {
    if (previous.current === defaultChecked) return;
    previous.current = defaultChecked;
    if (box.current !== null) box.current.checked = defaultChecked;
  }, [defaultChecked]);
  return (
    <input
      ref={box}
      type="checkbox"
      name={name}
      value={value}
      defaultChecked={defaultChecked}
      disabled={disabled}
      className="sr-only"
    />
  );
}

export { FilterToggleBox };
export type { FilterToggleBoxProps };
