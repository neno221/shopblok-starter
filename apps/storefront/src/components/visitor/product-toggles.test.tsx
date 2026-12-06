// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCompareItems, resetCompareStore } from "../../lib/visitor/compare";
import { resetVisitor, setVisitor } from "../../lib/visitor/store";
import { readGuestWishlistIds, resetGuestWishlistStore } from "../../lib/visitor/wishlist";
import { ProductToggles } from "./product-toggles";
import { ProductTogglesInner } from "./product-toggles-inner";

const { addWishlistAction, removeWishlistAction } = vi.hoisted(() => ({
  addWishlistAction: vi.fn(),
  removeWishlistAction: vi.fn(),
}));
vi.mock("../../lib/actions/wishlist", () => ({
  addWishlistAction,
  removeWishlistAction,
  mergeWishlistAction: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy = catalogs.en.molecules.compareToggle;
const wishlistCopy = catalogs.en.molecules.wishlistToggle;
const ITEM: CompareItem = {
  id: "prod_1",
  title: "Linen Shirt",
  href: "/en/products/linen-shirt",
  image: { src: "/media/shirt.jpg", alt: "Linen Shirt", width: 600, height: 800 },
};

describe("ProductToggles", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    resetCompareStore();
    resetGuestWishlistStore();
    resetVisitor();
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

  it("renders nothing during SSR", () => {
    const html = renderToStaticMarkup(
      <ProductToggles
        market="en-us"
        locale="en"
        item={ITEM}
        compare
        wishlist
        copy={copy}
        wishlistCopy={wishlistCopy}
      />,
    );
    expect(html).toBe("");
  });

  it("renders nothing when both compare and wishlist are disabled", () => {
    act(() => {
      root.render(
        <ProductToggles
          market="en-us"
          locale="en"
          item={ITEM}
          compare={false}
          wishlist={false}
          copy={copy}
          wishlistCopy={wishlistCopy}
        />,
      );
    });
    expect(host.firstChild).toBeNull();
  });

  it("renders CompareToggle after mount and syncs with visitor compare store", () => {
    act(() => {
      root.render(
        <ProductTogglesInner
          market="en-us"
          locale="en"
          item={ITEM}
          showCompare
          showWishlist={false}
          copy={copy}
        />,
      );
    });
    const button = host.querySelector<HTMLButtonElement>('[data-slot="compare-toggle-button"]')!;
    expect(button).not.toBeNull();
    expect(button.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      button.click();
    });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(getCompareItems("en-us")).toHaveLength(1);
    expect(host.querySelector('[role="status"]')?.textContent).toContain("1");

    act(() => {
      button.click();
    });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(getCompareItems("en-us")).toHaveLength(0);
  });

  it("renders WishlistToggle for guests and persists to shopblok:wishlist localStorage", async () => {
    act(() => {
      root.render(
        <ProductTogglesInner
          market="en-us"
          locale="en"
          item={ITEM}
          variantId="var_1"
          showCompare={false}
          showWishlist
          wishlistCopy={wishlistCopy}
        />,
      );
    });
    const button = host.querySelector<HTMLButtonElement>('[data-slot="wishlist-toggle-button"]')!;
    expect(button).not.toBeNull();
    expect(button.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      button.click();
    });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(readGuestWishlistIds()).toEqual(["prod_1"]);
    expect(addWishlistAction).not.toHaveBeenCalled();

    await act(async () => {
      button.click();
    });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(readGuestWishlistIds()).toEqual([]);
  });

  it("calls Medusa wishlist actions when a customer is signed in", async () => {
    setVisitor({
      cartCount: 0,
      consent: null,
      customer: { id: "cus_1", firstName: "Ada" },
      wishlist: [],
    });
    addWishlistAction.mockResolvedValue({ ok: true, data: { productIds: ["prod_1"] } });
    removeWishlistAction.mockResolvedValue({ ok: true, data: { productIds: [] } });

    act(() => {
      root.render(
        <ProductTogglesInner
          market="en-us"
          locale="en"
          item={ITEM}
          variantId="var_9"
          showCompare={false}
          showWishlist
          wishlistCopy={wishlistCopy}
        />,
      );
    });
    const button = host.querySelector<HTMLButtonElement>('[data-slot="wishlist-toggle-button"]')!;
    expect(button.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      button.click();
    });
    expect(addWishlistAction).toHaveBeenCalledWith({
      market: "en-us",
      productId: "prod_1",
      variantId: "var_9",
    });
    expect(button.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      button.click();
    });
    expect(removeWishlistAction).toHaveBeenCalledWith({
      market: "en-us",
      productId: "prod_1",
    });
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("ignores synchronous duplicate clicks before wishlistBusy state commits", async () => {
    setVisitor({
      cartCount: 0,
      consent: null,
      customer: { id: "cus_1", firstName: "Ada" },
      wishlist: [],
    });
    let resolveAdd!: (value: { ok: true; data: { productIds: string[] } }) => void;
    addWishlistAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAdd = resolve;
        }),
    );

    act(() => {
      root.render(
        <ProductTogglesInner
          market="en-us"
          locale="en"
          item={ITEM}
          showCompare={false}
          showWishlist
          wishlistCopy={wishlistCopy}
        />,
      );
    });
    const button = host.querySelector<HTMLButtonElement>('[data-slot="wishlist-toggle-button"]')!;

    act(() => {
      button.click();
      button.click();
    });
    await vi.waitFor(() => expect(addWishlistAction).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolveAdd({ ok: true, data: { productIds: ["prod_1"] } });
    });
    expect(addWishlistAction).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(host.querySelector('[data-slot="wishlist-toggle-status"]')?.textContent).toBe(
      wishlistCopy.added,
    );
  });
});
