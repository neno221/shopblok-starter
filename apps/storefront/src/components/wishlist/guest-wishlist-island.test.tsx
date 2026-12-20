// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { WishlistEntry } from "@shopblok/registry/contracts";
import { wishlistCopy } from "@shopblok/ui/templates/wishlist";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const addToCart = vi.fn();
vi.mock("../../lib/actions/cart", () => ({ addToCart }));

const renderGuestWishlist = vi.fn();
vi.mock("../../lib/actions/wishlist", () => ({ renderGuestWishlist }));

const setCartCount = vi.fn();
const setWishlist = vi.fn();
vi.mock("../../lib/visitor/store", () => ({ setCartCount, setWishlist }));

const useGuestWishlist = vi.fn();
const toggleGuestWishlist = vi.fn();
vi.mock("../../lib/visitor/wishlist", () => ({
  useGuestWishlist,
  toggleGuestWishlist,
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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { GuestWishlistIsland } = await import("./guest-wishlist-island");

const copy = wishlistCopy(catalogs.en);

const ENTRY: WishlistEntry = {
  id: "prod_1",
  title: "Heritage Hoodie",
  href: "/us/products/heritage-hoodie",
  price: { price: { amount: 64, currencyCode: "USD" }, varies: false },
  chosenVariantId: "var_1",
  choices: [{ variantId: "var_1", label: "M" }],
  availableInMarket: true,
  inStock: true,
};

function islandElement() {
  return (
    <GuestWishlistIsland
      market="en-us"
      initialVariant="grid"
      continueHref="/us/store"
      loginHref="/us/login?next=%2Fus%2Fwishlist"
      copy={copy}
      locale="en-US"
      prefetch={false}
    />
  );
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("GuestWishlistIsland (M8 T126)", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("renders an error alert when renderGuestWishlist rejects instead of staying blank", async () => {
    useGuestWishlist.mockReturnValue([{ productId: "prod_1" }]);
    renderGuestWishlist.mockRejectedValue(new Error("network down"));

    act(() => {
      root.render(islandElement());
    });
    await flush();

    const alert = host.querySelector('[data-slot="wishlist-error"]');
    expect(alert?.textContent).toBe(copy.formErrors.unavailable);
  });

  it("does not flash the empty state while a newly added item is resolving after clearing", async () => {
    useGuestWishlist.mockReturnValue([{ productId: "prod_1" }]);
    renderGuestWishlist.mockResolvedValue({ variant: "grid", items: [ENTRY] });

    act(() => {
      root.render(islandElement());
    });
    await flush();

    expect(host.textContent).toContain("Heritage Hoodie");
    expect(host.querySelector('[data-slot="wishlist-count"]')?.textContent).toBe("1 item");

    // Simulate clearing all items, then adding prod_2 while its fetch is still pending.
    useGuestWishlist.mockReturnValue([]);
    act(() => {
      root.render(islandElement());
    });
    expect(host.querySelector('[data-slot="wishlist-empty"]')).not.toBeNull();

    useGuestWishlist.mockReturnValue([{ productId: "prod_2" }]);
    renderGuestWishlist.mockReturnValue(new Promise(() => undefined));
    act(() => {
      root.render(islandElement());
    });
    expect(host.querySelector('[data-slot="wishlist-empty"]')).toBeNull();
  });

  it("renders an error alert when addToCart fails", async () => {
    useGuestWishlist.mockReturnValue([{ productId: "prod_1" }]);
    renderGuestWishlist.mockResolvedValue({ variant: "grid", items: [ENTRY] });
    addToCart.mockResolvedValue({ ok: false, errors: {}, form: "rejected" });

    act(() => {
      root.render(islandElement());
    });
    await flush();

    const addButton = host.querySelector('[data-slot="wishlist-add-to-cart"]') as HTMLButtonElement;
    expect(addButton).not.toBeNull();
    const form = host.querySelector('[data-slot="wishlist-add-form"]') as HTMLFormElement;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    await flush();

    const alert = host.querySelector('[data-slot="wishlist-error"]');
    expect(alert?.textContent).toBe(copy.cartErrors.rejected);
  });

  it("announces loading, item removal, and error in a persistent polite live region and moves focus on removal", async () => {
    const second: WishlistEntry = {
      ...ENTRY,
      id: "prod_2",
      title: "Canvas Tote",
      href: "/us/products/canvas-tote",
      chosenVariantId: "var_2",
    };

    // 1. While fetching, announces copy.wishlist.loading and marks aria-busy.
    let resolveFetch!: (answer: { variant: "grid"; items: WishlistEntry[] }) => void;
    useGuestWishlist.mockReturnValue([{ productId: "prod_1" }, { productId: "prod_2" }]);
    renderGuestWishlist.mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    act(() => {
      root.render(islandElement());
    });
    const status = host.querySelector('[data-slot="wishlist-status"]') as HTMLElement;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe(copy.wishlist.loading);

    // 2. Resolve with 2 items, remove the first -> announces removal and focuses next remove button.
    await act(async () => {
      resolveFetch({ variant: "grid", items: [ENTRY, second] });
      await Promise.resolve();
    });
    await flush();

    toggleGuestWishlist.mockReturnValueOnce({ ok: true, productIds: ["prod_2"] });
    const firstRemoveForm = host.querySelectorAll(
      '[data-slot="wishlist-remove-form"]',
    )[0] as HTMLFormElement;
    useGuestWishlist.mockReturnValue([{ productId: "prod_2" }]);
    renderGuestWishlist.mockResolvedValue({ variant: "grid", items: [second] });

    await act(async () => {
      firstRemoveForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      root.render(islandElement());
      await Promise.resolve();
    });
    await flush();

    expect(host.querySelector('[data-slot="wishlist-status"]')).toBe(status);
    expect(status.textContent).toBe("Removed Heritage Hoodie from your wishlist.");
    const remainingRemove = host.querySelector('[data-slot="wishlist-remove"]');
    expect(document.activeElement).toBe(remainingRemove);

    // 3. Remove the last item -> focuses empty-state CTA and announces removal.
    toggleGuestWishlist.mockReturnValueOnce({ ok: true, productIds: [] });
    const lastRemoveForm = host.querySelector(
      '[data-slot="wishlist-remove-form"]',
    ) as HTMLFormElement;
    useGuestWishlist.mockReturnValue([]);

    await act(async () => {
      lastRemoveForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      root.render(islandElement());
      await Promise.resolve();
    });
    await flush();

    expect(status.textContent).toBe("Removed Canvas Tote from your wishlist.");
    const emptyLink = host.querySelector('[data-slot="wishlist-empty"] a');
    expect(document.activeElement).toBe(emptyLink);
  });
});
