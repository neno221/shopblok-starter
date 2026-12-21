// Ours (T33, SETUP.md "Discovery and site-wide molecules (T33)"): one box of FilterGroup's checkbox
// facet, the Checkbox atom following the applied state. The listing's answer can tick or untick it
// while the page stays (a chip removed, "Clear all"), and an uncontrolled box keeps its old tick
// (audit H25). A new `key` would draw it anew, but the box a reader has just ticked and sent with
// Enter is one whose applied state changes, and remounting it would drop their focus. So it is
// controlled, and takes a changed `defaultChecked` while rendering, as PriceRange does; a tick not
// yet sent stays while the applied state stays. A client component: it keeps the checked state. It
// takes strings and booleans only; the server part makes the rest of the row.
"use client";

import { Checkbox } from "@shopblok/ui/atoms/checkbox";
import { useState } from "react";

type FilterCheckboxProps = {
  /** The form field: the facet's id. */
  name: string;
  /** What the field carries when this option is chosen. */
  value: string;
  /** Whether the option is applied: how the box starts, and what it follows. */
  defaultChecked: boolean;
  /** An option nothing is left in: it cannot be added (a chosen one can always be taken off). */
  disabled: boolean;
  /** The id of the label that names the box. */
  labelledBy: string;
};

function FilterCheckbox({
  name,
  value,
  defaultChecked,
  disabled,
  labelledBy,
}: FilterCheckboxProps) {
  const [checked, setChecked] = useState(defaultChecked);
  const [applied, setApplied] = useState(defaultChecked);
  if (applied !== defaultChecked) {
    setApplied(defaultChecked);
    setChecked(defaultChecked);
  }
  return (
    <Checkbox
      aria-labelledby={labelledBy}
      name={name}
      value={value}
      checked={checked}
      onCheckedChange={(next) => setChecked(next)}
      disabled={disabled}
    />
  );
}

export { FilterCheckbox };
export type { FilterCheckboxProps };
