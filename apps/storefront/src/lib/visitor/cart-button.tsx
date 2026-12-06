// D44 (T35): the header's cart as a browser island. A header renders `CartButton` without a count
// unless its page hands it this in the `cart` slot: the same button, with the number of items from
// the visitor store. The server and the first render in the browser draw the placeholder (the
// store's server snapshot is "unknown"), and the number arrives when the store has it, so a
// prerendered page never contains one. The first number the island learns is not news, so it is not
// announced; once the number changes from it, the button's live region says each new one (PR 57
// review).
"use client";

import { CartButton, type CartButtonProps } from "@shopblok/ui/organisms/header/cart-button";
import { useSeenCount } from "./use-seen-count";

export type VisitorCartButtonProps = Omit<CartButtonProps, "count" | "announce">;

export function VisitorCartButton(props: VisitorCartButtonProps) {
  const [count, announce] = useSeenCount((visitor) => visitor.cartCount);
  return <CartButton {...props} count={count} announce={announce} />;
}
