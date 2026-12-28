// Ours (T34, SETUP.md "Cart, checkout and account molecules (T34)"). The one client part of
// CartLineItem: the quantity stepper that sends its form by itself. A client component because a
// change has to be noticed (Base UI's number field commits on a pointer release, on a key and on
// blur) and the form submitted from there; everything else about the line is the server's. The
// stepper's hidden number input is named, so the form carries the quantity as it stands, and a
// change is sent half a second after the last one (SBP, cart.md: debounce 300 to 500 ms), or at
// once on Enter, so three presses on "+" are one request. Changing a quantity updates the cart in
// place; it is not a change of context (WCAG 3.2.2). The field shows what the shopper chose until
// the cart answers: when the cart's quantity changes, or the update ends (`pending` goes from true
// to false), or when the form is reset, it shows the cart's again, so a refused change (the stock)
// does not stay on screen. React 19 resets a form after its action, and the cart drawer's island
// resets it once its own request settles (H27). A reset that comes while a newer change still waits
// to be sent leaves that change alone.
// While `pending` the field is read-only: it keeps focus and its value, and changes nothing.
"use client";

import { QuantityStepper, type QuantityStepperProps } from "@shopblok/ui/atoms/quantity-stepper";
import { useEffect, useRef, useState } from "react";

/** Milliseconds after the last change before the form is sent. */
const SEND_AFTER_MS = 500;

type CartLineQuantityProps = {
  /** The field's name in the form (`quantity`). */
  name: string;
  /** What the cart holds for the line. */
  quantity: number;
  /** The most the stock allows. */
  max?: number;
  /** A line that cannot be bought (out of stock) cannot change. */
  disabled?: boolean;
  /** The line is being updated: the field is read-only and sends nothing. */
  pending?: boolean;
  /** Visual height matching QuantityStepper (`sm` 28 px default for Nova cart rows). */
  size?: QuantityStepperProps["size"];
  /** A BCP 47 tag such as `el-CY`: how the number is written. */
  locale: string;
  /** The three names, each with the line's in it ("Quantity, Heritage Hoodie"). */
  label: string;
  decrementLabel: string;
  incrementLabel: string;
};

function CartLineQuantity({
  name,
  quantity,
  max,
  disabled,
  pending = false,
  size = "sm",
  locale,
  label,
  decrementLabel,
  incrementLabel,
}: CartLineQuantityProps) {
  // `null` while the field is empty, which a shopper passes through on the way to a new number.
  const [value, setValue] = useState<number | null>(quantity);
  // How many times the form has been reset.
  const [resets, setResets] = useState(0);
  const [seen, setSeen] = useState({ quantity, pending, resets });
  // The cart's answer, taken in while rendering rather than in an effect (the React docs' way of
  // adjusting state when a prop changes): the field follows the cart when it moves, and when an
  // update ends or the form is reset it goes back to what the cart holds.
  if (seen.quantity !== quantity || seen.pending !== pending || seen.resets !== resets) {
    setSeen({ quantity, pending, resets });
    if (seen.quantity !== quantity || (seen.pending && !pending) || seen.resets !== resets) {
      setValue(quantity);
    }
  }

  const wrapper = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Drops a send that is waiting. `timer` is set only while one waits.
  function drop() {
    clearTimeout(timer.current);
    timer.current = undefined;
  }
  // The listener only counts: its closure may hold the quantity from before the cart's answer,
  // which the render above reads as it is now.
  useEffect(() => {
    const form = wrapper.current?.closest("form");
    const onReset = () => {
      if (timer.current === undefined) setResets((count) => count + 1);
    };
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, []);
  // `pending` as it is when the timer fires, not when the change was made: a line whose remove was
  // pressed in the meantime sends no quantity (PR 56 review). Becoming pending also drops a send
  // that is waiting.
  const pendingNow = useRef(pending);
  useEffect(() => {
    pendingNow.current = pending;
    if (pending) drop();
  }, [pending]);

  function submit() {
    timer.current = undefined;
    if (pendingNow.current) return;
    wrapper.current?.closest("form")?.requestSubmit();
  }

  function send(next: number | null) {
    drop();
    if (next === null) {
      // Left empty: the cart's quantity comes back rather than a field that posts nothing.
      setValue(quantity);
      return;
    }
    if (pending || next === quantity) return;
    timer.current = setTimeout(submit, SEND_AFTER_MS);
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- catches Enter bubbling from the nested QuantityStepper <input>
    <div
      ref={wrapper}
      data-slot="cart-line-quantity"
      className="min-w-0"
      onKeyDown={(event) => {
        // Enter in the field applies what was typed; the form has no submit button to do it. An
        // empty field has nothing to apply: leaving it brings the cart's quantity back.
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          // What is on screen, not `value`: after an answer the two can differ.
          if (event.target.value.trim() === "") return;
          // Base UI keeps typed text over any later value until the field is left, so a refused
          // number would stay on screen (H27). Its blur handling ends that and commits the text;
          // focus does not move. `value` here may be the cart's, put back under the typed text,
          // so nothing is sent from it: the send the commit (or a press) left waiting goes now.
          // Through a timer, so that React has written the number into the form first.
          event.target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
          if (timer.current === undefined) return;
          clearTimeout(timer.current);
          timer.current = setTimeout(submit, 0);
        }
      }}
    >
      <QuantityStepper
        name={name}
        value={value}
        onValueChange={setValue}
        onValueCommitted={send}
        min={1}
        max={max}
        size={size}
        locale={locale}
        disabled={disabled}
        readOnly={pending}
        label={label}
        decrementLabel={decrementLabel}
        incrementLabel={incrementLabel}
      />
    </div>
  );
}

export { CartLineQuantity };
export type { CartLineQuantityProps };
