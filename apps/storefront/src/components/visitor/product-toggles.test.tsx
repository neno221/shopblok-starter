// @vitest-environment happy-dom
import { catalogs } from "@shopblok/i18n";
import type { CompareItem } from "@shopblok/registry/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCompareItems, resetCompareStore } from "../../lib/visitor/compare";
import { ProductToggles } from "./product-toggles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const copy = catalogs.en.molecules.compareToggle;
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
    window.localStorage.clear();
    resetCompareStore();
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
      <ProductToggles market="en-us" locale="en" item={ITEM} compare copy={copy} />,
    );
    expect(html).toBe("");
  });

  it("renders nothing when features.compare is disabled", () => {
    act(() => {
      root.render(
        <ProductToggles market="en-us" locale="en" item={ITEM} compare={false} copy={copy} />,
      );
    });
    expect(host.firstChild).toBeNull();
  });

  it("renders CompareToggle after mount and syncs with visitor compare store", () => {
    act(() => {
      root.render(<ProductToggles market="en-us" locale="en" item={ITEM} compare copy={copy} />);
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
});
