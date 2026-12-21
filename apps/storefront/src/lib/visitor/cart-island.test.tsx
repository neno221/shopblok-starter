// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CartIsland } from "./cart-island";
import { resetVisitor } from "./store";

// H27: the drawer's submit never reaches React, so React does not reset the form after it. The
// island resets a quantity's form once the change settles, whatever the answer; a promo form keeps
// what was typed. The actions and the drawer are stand-ins: forms named as the drawer's are.

const actions = vi.hoisted(() => ({ renderCartDrawer: vi.fn(), changeCartInDrawer: vi.fn() }));
vi.mock("../actions/cart-islands", () => actions);
vi.mock("@shopblok/ui/organisms/cart-drawer-client", () => ({
  CartDrawerClient: ({ body }: { body: ReactNode }) => <div data-slot="stub">{body}</div>,
}));

const body = (
  <>
    <form data-slot="cart-line-item-update">
      <input name="quantity" defaultValue="2" />
      <button>Update</button>
    </form>
    <form data-slot="promo-code-apply">
      <input name="code" defaultValue="" />
      <button>Apply</button>
    </form>
  </>
);
const answer = { parts: { body }, count: 2 };

// React warns about act() unless the environment says it is a test.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  resetVisitor();
  vi.resetAllMocks();
});

const form = (slot: string) =>
  document.querySelector(`form[data-slot="${slot}"]`) as HTMLFormElement;
const input = (slot: string) => form(slot).querySelector("input") as HTMLInputElement;

async function openDrawer() {
  actions.renderCartDrawer.mockResolvedValue(answer);
  const holder = document.body.appendChild(document.createElement("div"));
  root = createRoot(holder);
  act(() =>
    root?.render(
      <CartIsland
        market="us"
        miniCart="drawer"
        quickCart="off"
        href="/us/cart"
        copy={catalogs.en.organisms.header}
        locale="en-US"
      />,
    ),
  );
  act(() => (document.querySelector('a[data-slot="cart-button"]') as HTMLAnchorElement).click());
  await vi.waitFor(() => expect(document.querySelector('[data-slot="stub"]')).not.toBeNull());
}

/** Types into a drawer form's field, submits it and lets the island's request settle. */
async function change(slot: string, value: string) {
  input(slot).value = value;
  await act(async () => {
    // A press on the button: happy-dom gives `requestSubmit()` the form as the submitter.
    (form(slot).querySelector("button") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(actions.changeCartInDrawer).toHaveBeenCalled());
  });
}

const outcomes = [
  ["answers the cart unchanged", () => actions.changeCartInDrawer.mockResolvedValue(answer)],
  ["answers nothing", () => actions.changeCartInDrawer.mockResolvedValue(null)],
  ["fails", () => actions.changeCartInDrawer.mockRejectedValue(new Error("offline"))],
] as const;

describe("the cart drawer's island", () => {
  it.each(outcomes)("resets a quantity's form when the action %s", async (_, arrange) => {
    await openDrawer();
    arrange();
    await change("cart-line-item-update", "7");
    expect(input("cart-line-item-update").value).toBe("2");
  });

  it.each(outcomes)("leaves a promo code in its field when the action %s", async (_, arrange) => {
    await openDrawer();
    arrange();
    await change("promo-code-apply", "NOPE");
    expect(input("promo-code-apply").value).toBe("NOPE");
  });
});
