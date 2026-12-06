import { catalogs, formatMessage, LOCALES, type Locale } from "@shopblok/i18n";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WishlistButton } from "./wishlist-button";

const htmlLang = { en: "en-US", el: "el-CY", de: "de-DE", fr: "fr-CH" } as const;
const plain = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
const copy = (locale: Locale) => catalogs[locale].organisms.header;

function button(
  locale: Locale,
  count?: number,
  announce?: boolean,
  layout: "icon" | "text" | "drawer" = "icon",
) {
  return (
    <WishlistButton
      href="/us/wishlist"
      count={count}
      copy={copy(locale)}
      locale={htmlLang[locale]}
      announce={announce}
      layout={layout}
    />
  );
}

const region = () => document.querySelector('[data-slot="wishlist-count"]');

describe("WishlistButton (M8 T126)", () => {
  it("without a count is the placeholder: heart, name alone, empty live region, no badge", () => {
    render(button("en"));
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/us/wishlist");
    expect(plain(link.textContent)).toBe("Wishlist");
    expect(region()?.getAttribute("aria-live")).toBe("polite");
    expect(region()?.textContent).toBe("");
    expect(link.contains(region())).toBe(false);
    expect(link.querySelector('[data-slot="wishlist-badge"]')).toBeNull();
  });

  it("puts no number in the server HTML when count is omitted", () => {
    const html = renderToStaticMarkup(button("en"));
    expect(html.replace(/<[^>]*>/g, "")).not.toMatch(/\d/);
    expect(html).not.toMatch(/aria-label=/);
  });

  it.each(LOCALES)("names the wishlist and its items, and draws the badge (%s)", (locale) => {
    render(button(locale, 3));
    const words = formatMessage(copy(locale).wishlistItems, { count: 3 }, htmlLang[locale]);
    const link = screen.getByRole("link", { name: plain(`${copy(locale).wishlist} ${words}`) });
    expect(region()?.textContent).toBe("");
    const badge = link.querySelector('[data-slot="wishlist-badge"]');
    expect(badge?.textContent).toBe("3");
    expect(badge?.getAttribute("aria-hidden")).toBe("true");
  });

  it.each(LOCALES)(
    "announces the updated count in its live region when announce is true (%s)",
    (locale) => {
      const { rerender } = render(button(locale, 3));
      rerender(button(locale, 4, true));
      const words = formatMessage(copy(locale).wishlistItems, { count: 4 }, htmlLang[locale]);
      expect(plain(region()?.textContent)).toBe(plain(`${copy(locale).wishlist} ${words}`));
    },
  );

  it("says an empty wishlist is empty without drawing a badge", () => {
    render(button("en", 0));
    expect(screen.getByRole("link", { name: "Wishlist empty" })).toBeTruthy();
    expect(document.querySelector('[data-slot="wishlist-badge"]')).toBeNull();
  });

  it("writes more than 99 items as 99+ in the badge and keeps the full count in the accessible name", () => {
    render(button("de", 120));
    expect(screen.getByRole("link", { name: "Wunschliste 120 Artikel" })).toBeTruthy();
    expect(document.querySelector('[data-slot="wishlist-badge"]')?.textContent).toBe("99+");
  });

  it("renders text layout without sr-only when count is omitted", () => {
    render(button("en", undefined, false, "text"));
    const link = screen.getByRole("link", { name: "Wishlist" });
    expect(link.querySelector(".sr-only")).toBeNull();
  });

  it("renders drawer layout as a full-width row with label and pill badge", () => {
    render(button("en", 4, false, "drawer"));
    const link = screen.getByRole("link", { name: "Wishlist 4 items" });
    expect(link.className).toContain("w-full");
    expect(link.querySelector('[data-slot="wishlist-badge"]')?.textContent).toBe("4");
  });

  it("imports only formatters from @shopblok/i18n/format so catalogs stay out of the chunk", () => {
    const source = readFileSync(path.join(import.meta.dirname, "wishlist-button.tsx"), "utf8");
    const imports = [...source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+"([^"]+)";/gms)];
    for (const [, isType, from] of imports) {
      if (from === "@shopblok/i18n") expect(isType, from).toBe("type ");
    }
    expect(imports.map(([, , from]) => from)).toContain("@shopblok/i18n/format");
  });
});
