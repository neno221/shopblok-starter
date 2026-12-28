import { catalogs, LOCALES } from "@shopblok/i18n";
import type { WishlistEntry } from "@shopblok/registry/contracts";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WishlistTemplate, wishlistCopy } from "./wishlist";

vi.mock("next/link", async () =>
  (await import("../test-support/next-link-stand-in")).nextLinkStandIn(),
);

const ITEMS: WishlistEntry[] = [
  {
    id: "prod_1",
    title: "Heritage Hoodie",
    href: "/us/products/demo-heritage-hoodie",
    price: {
      price: { amount: 64, currencyCode: "USD" },
      varies: false,
    },
    chosenVariantId: "var_1",
    chosenVariantLabel: "M / Black",
    choices: [{ variantId: "var_1", label: "M / Black" }],
    availableInMarket: true,
    inStock: true,
  },
  {
    id: "prod_2",
    title: "Canvas Tote",
    href: "/us/products/demo-canvas-tote",
    price: {
      price: { amount: 24, currencyCode: "USD" },
      varies: true,
    },
    choices: [
      { variantId: "var_2a", label: "Natural" },
      { variantId: "var_2b", label: "Black" },
    ],
    availableInMarket: true,
    inStock: true,
  },
  {
    id: "prod_3",
    title: "Unavailable Hat",
    href: "/us/store",
    choices: [],
    availableInMarket: false,
    inStock: false,
  },
];

describe("WishlistTemplate (M8 T126)", () => {
  it.each(LOCALES)("renders grid and list layouts with form actions (%s)", (locale) => {
    const copy = wishlistCopy(catalogs[locale]);
    for (const variant of ["grid", "list"] as const) {
      const { unmount } = render(
        <WishlistTemplate
          variant={variant}
          items={ITEMS}
          continueHref="/us/store"
          loginHref="/us/login"
          mode="customer"
          copy={copy}
          locale="en-US"
          addToCartAction="/add"
          removeAction="/remove"
          prefetch={false}
        />,
      );
      expect(screen.getByRole("main").getAttribute("data-variant")).toBe(variant);
      expect(screen.getByRole("heading", { level: 1, name: copy.wishlist.title })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: new RegExp(copy.wishlist.addToCart) }),
      ).toBeTruthy();
      expect(
        screen.getByRole("link", { name: new RegExp(copy.wishlist.chooseOptions) }),
      ).toBeTruthy();
      expect(
        screen.getAllByRole("button", { name: new RegExp(copy.wishlist.remove) }),
      ).toHaveLength(3);
      expect(screen.getByText(copy.wishlist.unavailable)).toBeTruthy();
      for (const link of document.querySelectorAll('a[data-slot="wishlist-item-title"]')) {
        expect(link.className).toContain("relative");
        expect(link.className).toContain("after:-inset-y-[6px]");
      }
      unmount();
    }
  });

  it("renders empty state when there are no items", () => {
    const copy = wishlistCopy(catalogs.en);
    render(
      <WishlistTemplate
        variant="grid"
        items={[]}
        continueHref="/us/store"
        loginHref="/us/login"
        mode="customer"
        copy={copy}
        locale="en-US"
        prefetch={false}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: copy.wishlist.emptyTitle })).toBeTruthy();
    expect(screen.getByRole("link", { name: copy.wishlist.emptyAction }).getAttribute("href")).toBe(
      "/us/store",
    );
  });

  it("renders guest no-JS notice with sign-in link when noScriptGuest is true", () => {
    const copy = wishlistCopy(catalogs.en);
    render(
      <WishlistTemplate
        variant="grid"
        items={[]}
        continueHref="/us/store"
        loginHref="/us/login?next=%2Fus%2Fwishlist"
        mode="guest"
        noScriptGuest
        copy={copy}
        locale="en-US"
        prefetch={false}
      />,
    );
    expect(screen.getByText(copy.wishlist.guestNoScript)).toBeTruthy();
    expect(screen.getByRole("link", { name: copy.wishlist.guestSignIn }).getAttribute("href")).toBe(
      "/us/login?next=%2Fus%2Fwishlist",
    );
  });

  it("renders flash error alerts for rejected and rate-limited form actions", () => {
    const copy = wishlistCopy(catalogs.en);
    const { rerender } = render(
      <WishlistTemplate
        variant="grid"
        items={ITEMS}
        continueHref="/us/store"
        loginHref="/us/login"
        mode="customer"
        errors={{ form: "rejected" }}
        copy={copy}
        locale="en-US"
        prefetch={false}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe(copy.formErrors.rejected);

    rerender(
      <WishlistTemplate
        variant="grid"
        items={ITEMS}
        continueHref="/us/store"
        loginHref="/us/login"
        mode="customer"
        errors={{ form: "too-many", retryAfter: 120 }}
        copy={copy}
        locale="en-US"
        prefetch={false}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("2 minutes");
  });
});
