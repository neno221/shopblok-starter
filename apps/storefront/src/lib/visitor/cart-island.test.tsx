// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { CartDrawerClientProps } from "@shopblok/ui/organisms/cart-drawer-client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceAdded } from "./cart-events";

const cartIslandsMocks = vi.hoisted(() => ({
  renderCartDrawer: vi.fn(),
  changeCartInDrawer: vi.fn(),
  renderQuickCart: vi.fn(),
}));

vi.mock("../actions/cart-islands", () => cartIslandsMocks);

vi.mock("@shopblok/ui/organisms/cart-drawer-client", () => ({
  CartDrawerClient: ({ body, open, busy, status }: CartDrawerClientProps) =>
    open ? (
      <div data-slot="cart-drawer" role="dialog" aria-modal="true">
        <button type="button" data-slot="cart-drawer-close">
          Close
        </button>
        <div data-slot="cart-drawer-body" aria-busy={busy || undefined}>
          {body}
        </div>
        <p role="status" aria-live="polite" data-slot="cart-drawer-status" className="sr-only">
          {status?.text ? <span key={status.seq}>{status.text}</span> : null}
        </p>
      </div>
    ) : null,
}));

vi.mock("@shopblok/ui/organisms/quick-cart-dropdown-client", () => ({
  QuickCartDropdownClient: ({ open }: { open?: boolean }) =>
    open ? <div data-slot="quick-cart-dropdown" role="dialog" /> : null,
}));

vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({
      href,
      children,
      prefetch: _prefetch,
      ...rest
    }: {
      href: string;
      children: React.ReactNode;
      prefetch?: boolean | null;
    }) => React.createElement("a", { href, ...rest }, children),
  };
});

const { CartIsland } = await import("./cart-island");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;

const headerCopy = catalogs.en.organisms.header;
const drawerCopy = catalogs.en.organisms.cartDrawer;

function drawerParts(lines: { id: string; title: string }[]) {
  return {
    copy: {
      open: drawerCopy.open,
      items: `${lines.length} items`,
      title: drawerCopy.title,
      count: `${lines.length} items`,
      close: drawerCopy.close,
      note: drawerCopy.note,
      checkout: drawerCopy.checkout,
      viewCart: drawerCopy.viewCart,
      removed: drawerCopy.removed,
      error: drawerCopy.error,
    },
    body:
      lines.length > 0 ? (
        <div>
          {lines.map((line) => (
            <article key={line.id} data-slot="cart-line-item">
              <h3 data-slot="cart-line-item-title">{line.title}</h3>
              <form data-slot="cart-line-item-remove">
                <input type="hidden" name="lineId" value={line.id} />
                <button type="submit">Remove {line.title}</button>
              </form>
            </article>
          ))}
        </div>
      ) : (
        <div data-slot="empty-state">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- standalone Vitest fixture without Next router */}
          <a href="/us/store">Continue shopping</a>
        </div>
      ),
    cartHref: "/us/cart",
    checkoutHref: "/us/checkout",
  };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("CartIsland (S5, m8-cart)", () => {
  it("tracks busy state, announces removals and errors, and moves focus on line removal", async () => {
    const initial = drawerParts([
      { id: "line_1", title: "Heritage Hoodie" },
      { id: "line_2", title: "Canvas Tote" },
    ]);
    cartIslandsMocks.renderCartDrawer.mockResolvedValueOnce({ parts: initial, count: 2 });

    await act(async () => {
      root.render(
        <CartIsland
          market="en-us"
          miniCart="drawer"
          quickCart="dropdown"
          href="/us/cart"
          copy={headerCopy}
          locale="en-US"
        />,
      );
    });

    const link = container.querySelector('a[data-slot="cart-button"]') as HTMLAnchorElement;
    await act(async () => {
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
      await import("./cart-drawer-shell");
      await Promise.resolve();
      await Promise.resolve();
    });
    await flush();

    // Remove first item with a deferred promise so we can assert aria-busy while in flight.
    let resolveRemove!: (
      answer: { parts: ReturnType<typeof drawerParts>; count: number } | null,
    ) => void;
    cartIslandsMocks.changeCartInDrawer.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRemove = resolve;
      }),
    );

    const firstForm = container.querySelectorAll(
      '[data-slot="cart-line-item-remove"]',
    )[0] as HTMLFormElement;
    act(() => {
      firstForm.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    });
    expect(
      container.querySelector('[data-slot="cart-drawer-body"]')?.getAttribute("aria-busy"),
    ).toBe("true");

    await act(async () => {
      resolveRemove({
        parts: drawerParts([{ id: "line_2", title: "Canvas Tote" }]),
        count: 1,
      });
      await Promise.resolve();
    });
    await flush();

    expect(
      container.querySelector('[data-slot="cart-drawer-body"]')?.getAttribute("aria-busy"),
    ).toBeNull();
    expect(container.querySelector('[data-slot="cart-drawer-status"]')?.textContent).toBe(
      "Removed Heritage Hoodie from your cart.",
    );
    const remainingBtn = container.querySelector('[data-slot="cart-line-item-remove"] button');
    expect(document.activeElement).toBe(remainingBtn);

    // Failed change announces copy.error instead of swallowing silently.
    cartIslandsMocks.changeCartInDrawer.mockResolvedValueOnce(null);
    const secondForm = container.querySelector(
      '[data-slot="cart-line-item-remove"]',
    ) as HTMLFormElement;
    await act(async () => {
      secondForm.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    await flush();

    expect(container.querySelector('[data-slot="cart-drawer-status"]')?.textContent).toBe(
      drawerCopy.error,
    );

    // Removing the last item focuses the empty-state CTA.
    cartIslandsMocks.changeCartInDrawer.mockResolvedValueOnce({
      parts: drawerParts([]),
      count: 0,
    });
    await act(async () => {
      secondForm.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    await flush();

    expect(container.querySelector('[data-slot="cart-drawer-status"]')?.textContent).toBe(
      "Removed Canvas Tote from your cart.",
    );
    expect(document.activeElement).toBe(container.querySelector('[data-slot="empty-state"] a'));
  });

  it("skips opening QuickCartDropdown when another aria-modal dialog is open (m8-cart)", async () => {
    cartIslandsMocks.renderQuickCart.mockResolvedValue({
      copy: catalogs.en.organisms.quickCartDropdown,
    });
    await act(async () => {
      root.render(
        <CartIsland
          market="en-us"
          miniCart="drawer"
          quickCart="dropdown"
          href="/us/cart"
          copy={headerCopy}
          locale="en-US"
        />,
      );
    });

    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    document.body.append(modal);
    try {
      act(() => {
        announceAdded("line_1");
      });
      await flush();
      expect(cartIslandsMocks.renderQuickCart).not.toHaveBeenCalled();
      expect(container.querySelector('[data-slot="quick-cart-dropdown"]')).toBeNull();
    } finally {
      modal.remove();
    }
  });
});
