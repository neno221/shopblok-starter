import { catalogs } from "@shopblok/i18n";
import type { CompareProduct } from "@shopblok/registry/contracts";
import { render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { compareCopy, CompareTemplate } from "./compare";

const PRODUCTS: CompareProduct[] = [
  {
    id: "prod_1",
    handle: "linen-shirt",
    title: "Linen Shirt",
    href: "/en/products/linen-shirt",
    image: { src: "https://example.com/shirt.jpg", alt: "Linen Shirt", width: 800, height: 800 },
    price: { price: { amount: 7500, currencyCode: "EUR" }, varies: false },
    variantCount: 1,
    variantId: "var_1",
    available: true,
    removeHref: "/en/compare?ids=prod_2",
  },
  {
    id: "prod_2",
    handle: "cotton-jacket",
    title: "Cotton Jacket",
    href: "/en/products/cotton-jacket",
    image: { src: "https://example.com/jacket.jpg", alt: "Cotton Jacket", width: 800, height: 800 },
    price: { price: { amount: 14000, currencyCode: "EUR" }, varies: false },
    variantCount: 3,
    available: true,
    removeHref: "/en/compare?ids=prod_1",
  },
  {
    id: "prod_3",
    handle: "wool-scarf",
    title: "Wool Scarf",
    href: "/en/products/wool-scarf",
    price: { price: { amount: 4500, currencyCode: "EUR" }, varies: false },
    variantCount: 1,
    variantId: "var_3",
    available: false,
    removeHref: "/en/compare?ids=prod_1,prod_2",
  },
];

describe("CompareTemplate", () => {
  it("renders the empty state when fewer than 2 products are provided", () => {
    const copy = compareCopy(catalogs.en);
    const { container } = render(
      <CompareTemplate
        title={copy.compare.title}
        products={PRODUCTS.slice(0, 1)}
        rows={[]}
        storeHref="/en/products"
        copy={copy}
        locale="en"
      />,
    );

    const root = container.querySelector("[data-slot=compare-template]") as HTMLElement;
    expect(root.tagName).toBe("MAIN");
    expect(within(root).getByRole("heading", { level: 1 }).textContent).toBe(
      copy.compare.empty.title,
    );
    const cta = root.querySelector("[data-slot=compare-empty-action]") as HTMLAnchorElement;
    expect(cta.getAttribute("href")).toBe("/en/products");
    expect(root.querySelector("[data-slot=comparison-table]")).toBeNull();
  });

  it("renders comparison table with availability, custom rows, add-to-cart form, choose-options link, sold-out button, and remove links", () => {
    const copy = compareCopy(catalogs.en);
    const addToCartAction = vi.fn();
    const { container } = render(
      <CompareTemplate
        title={copy.compare.title}
        products={PRODUCTS}
        rows={[{ label: "Fabric", values: ["Linen", "Cotton", null] }]}
        storeHref="/en/products"
        copy={copy}
        locale="en"
        addToCartAction={addToCartAction}
        as="div"
      />,
    );

    const root = container.querySelector("[data-slot=compare-template]") as HTMLElement;
    expect(root.tagName).toBe("DIV");
    expect(within(root).getByRole("heading", { level: 1 }).textContent).toBe(copy.compare.title);

    const table = root.querySelector("[data-slot=comparison-table]") as HTMLElement;
    expect(table).not.toBeNull();
    expect(within(table).getByText("Fabric")).toBeTruthy();
    expect(within(table).getByText("Linen")).toBeTruthy();
    expect(within(table).getByText(copy.comparison.missing)).toBeTruthy();
    expect(within(table).getAllByText(copy.inStock)).toHaveLength(2);
    expect(within(table).getByText(copy.outOfStock)).toBeTruthy();

    // Single-variant in-stock product renders server form with variantId & Add to cart button.
    const addButton = root.querySelector("[data-slot=compare-add-to-cart]") as HTMLButtonElement;
    expect(addButton.type).toBe("submit");
    const form = addButton.closest("form") as HTMLFormElement;
    const variantInput = form.querySelector('input[name="variantId"]') as HTMLInputElement;
    expect(variantInput.value).toBe("var_1");

    // Multi-variant in-stock product renders Choose options link.
    const chooseLink = root.querySelector(
      "[data-slot=compare-choose-options]",
    ) as HTMLAnchorElement;
    expect(chooseLink.getAttribute("href")).toBe("/en/products/cotton-jacket");

    // Out-of-stock product renders disabled Sold out button.
    const soldOutBtn = within(table).getByRole("button", {
      name: /Sold out/i,
    }) as HTMLButtonElement;
    expect(soldOutBtn.disabled).toBe(true);

    // Every product has a JS-free Remove link carrying its removeHref and data-product-id.
    const removeLinks = root.querySelectorAll<HTMLAnchorElement>("[data-slot=compare-remove]");
    expect(removeLinks).toHaveLength(3);
    expect(removeLinks[0]!.getAttribute("href")).toBe("/en/compare?ids=prod_2");
    expect(removeLinks[0]!.dataset.productId).toBe("prod_1");
    expect(removeLinks[0]!.textContent).toBe(`${copy.compare.remove} Linen Shirt`);
  });
});
