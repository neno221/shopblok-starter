import { readFileSync } from "node:fs";
import path from "node:path";
import { catalogs, formatMessage, LOCALES, type Locale } from "@shopblok/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { findViolations } from "../test-support/class-rules";
import { WishlistToggle, type WishlistToggleProps } from "./wishlist-toggle";

const htmlLang = { en: "en-US", el: "el-CY", de: "de-DE", fr: "fr-CH" } as const;
const copyOf = (locale: Locale) => catalogs[locale].molecules.wishlistToggle;

function setup(locale: Locale = "en", props: Partial<WishlistToggleProps> = {}) {
  return render(
    <WishlistToggle
      productTitle="Heritage Hoodie"
      pressed={false}
      copy={copyOf(locale)}
      locale={htmlLang[locale]}
      {...props}
    />,
  );
}

describe("WishlistToggle", () => {
  it.each(LOCALES)(
    "renders a 44px toggle button with stable accessible name and aria-pressed in %s",
    (locale) => {
      const { rerender } = setup(locale);
      const stableName = formatMessage(
        copyOf(locale).saveLabel,
        { title: "Heritage Hoodie" },
        htmlLang[locale],
      );
      const button = screen.getByRole("button", { name: stableName });
      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(button.className).toContain("size-11");

      rerender(
        <WishlistToggle
          productTitle="Heritage Hoodie"
          pressed={true}
          copy={copyOf(locale)}
          locale={htmlLang[locale]}
        />,
      );
      const pressedButton = screen.getByRole("button", { name: stableName });
      expect(pressedButton.getAttribute("aria-pressed")).toBe("true");
      const svg = pressedButton.querySelector("svg");
      expect(svg?.getAttribute("class")).toContain("fill-current");
    },
  );

  it("renders button appearance with stable visible label at start of accessible name (WCAG 2.5.3 / APG)", () => {
    const { rerender } = setup("en", { appearance: "button", pressed: false });
    const btn = screen.getByRole("button");
    expect(btn.textContent).toBe("Save to wishlist, Heritage Hoodie");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.className).toContain("min-h-11");

    rerender(
      <WishlistToggle
        productTitle="Heritage Hoodie"
        pressed={true}
        appearance="button"
        copy={copyOf("en")}
        locale={htmlLang.en}
      />,
    );
    const pressedBtn = screen.getByRole("button");
    expect(pressedBtn.textContent).toBe("Save to wishlist, Heritage Hoodie");
    expect(pressedBtn.getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps button focusable and blocks clicks when busy", () => {
    const onToggle = vi.fn();
    setup("en", { busy: true, appearance: "button", onToggle });
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.getAttribute("aria-busy")).toBe("true");
    expect(btn.textContent).toBe("Updating wishlist…, Heritage Hoodie");
    fireEvent.click(btn);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("announces saved, removed, full, and repeated errors in a polite status live region (WCAG 4.1.3)", () => {
    const onToggle = vi
      .fn()
      .mockReturnValueOnce({ ok: true, action: "added" })
      .mockReturnValueOnce({ ok: false, reason: "full" })
      .mockReturnValueOnce({ ok: false, reason: "error" })
      .mockReturnValueOnce({ ok: false, reason: "error" })
      .mockReturnValueOnce({ ok: true, action: "removed" });
    const { rerender } = setup("en", { onToggle });
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("");

    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Saved to wishlist");

    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Wishlist is full (100 max)");

    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Could not update wishlist");
    const firstErrorNode = status.firstElementChild;
    expect(firstErrorNode).not.toBeNull();

    // Repeated error click replaces the keyed inner span so screen readers re-announce it.
    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Could not update wishlist");
    expect(status.firstElementChild).not.toBe(firstErrorNode);

    rerender(
      <WishlistToggle
        productTitle="Heritage Hoodie"
        pressed={true}
        copy={copyOf("en")}
        locale={htmlLang.en}
        onToggle={onToggle}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Removed from wishlist");
  });

  it("keeps the file clean of class rule violations, em dashes, and catalog imports", () => {
    const source = readFileSync(path.join(import.meta.dirname, "wishlist-toggle.tsx"), "utf8");
    expect(findViolations(source)).toEqual([]);
    expect(source).not.toContain("\u2014");
    expect(source).toMatch(/^"use client";/m);
    expect(source).toContain('from "@shopblok/i18n/format"');
    expect(source).not.toMatch(/^import (?!type)[^;]*from "@shopblok\/i18n";/m);
  });
});
