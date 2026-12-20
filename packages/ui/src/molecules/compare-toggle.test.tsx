import { readFileSync } from "node:fs";
import path from "node:path";
import { catalogs, formatMessage, LOCALES, type Locale } from "@shopblok/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { findViolations } from "../test-support/class-rules";
import { CompareToggle, type CompareToggleProps } from "./compare-toggle";

const htmlLang = { en: "en-US", el: "el-CY", de: "de-DE", fr: "fr-CH" } as const;
const copyOf = (locale: Locale) => catalogs[locale].molecules.compareToggle;

function setup(locale: Locale = "en", props: Partial<CompareToggleProps> = {}) {
  return render(
    <CompareToggle
      productTitle="Heritage Hoodie"
      pressed={false}
      count={0}
      max={4}
      copy={copyOf(locale)}
      locale={htmlLang[locale]}
      {...props}
    />,
  );
}

describe("CompareToggle", () => {
  it.each(LOCALES)(
    "renders a 44px toggle button with stable accessible name and aria-pressed in %s",
    (locale) => {
      const { rerender } = setup(locale);
      const stableName = formatMessage(
        copyOf(locale).addLabel,
        { title: "Heritage Hoodie" },
        htmlLang[locale],
      );
      const button = screen.getByRole("button", { name: stableName });
      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(button.className).toContain("size-11");

      rerender(
        <CompareToggle
          productTitle="Heritage Hoodie"
          pressed={true}
          count={1}
          max={4}
          copy={copyOf(locale)}
          locale={htmlLang[locale]}
        />,
      );
      const pressedButton = screen.getByRole("button", { name: stableName });
      expect(pressedButton.getAttribute("aria-pressed")).toBe("true");
    },
  );

  it("renders button appearance with stable visible label at start of accessible name (WCAG 2.5.3 / APG)", () => {
    const { rerender } = setup("en", { appearance: "button", pressed: false });
    const btn = screen.getByRole("button");
    expect(btn.textContent).toBe("Compare, Heritage Hoodie");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.className).toContain("min-h-11");

    rerender(
      <CompareToggle
        productTitle="Heritage Hoodie"
        pressed={true}
        appearance="button"
        copy={copyOf("en")}
        locale={htmlLang.en}
      />,
    );
    const pressedBtn = screen.getByRole("button");
    expect(pressedBtn.textContent).toBe("Compare, Heritage Hoodie");
    expect(pressedBtn.getAttribute("aria-pressed")).toBe("true");
  });

  it("announces add, remove, and repeated full refusals in a polite status live region (WCAG 4.1.3)", () => {
    const onToggle = vi
      .fn()
      .mockReturnValueOnce({ ok: true, count: 1 })
      .mockReturnValueOnce({ ok: false, reason: "full" })
      .mockReturnValueOnce({ ok: false, reason: "full" })
      .mockReturnValueOnce({ ok: true, count: 0 });
    const { rerender } = setup("en", { onToggle, count: 0 });
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("");

    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Added to compare (1 of 4)");

    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Compare list is full (4 max)");
    const firstFullNode = status.firstElementChild;
    expect(firstFullNode).not.toBeNull();

    // Repeated full click replaces the keyed inner span so screen readers re-announce it.
    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Compare list is full (4 max)");
    expect(status.firstElementChild).not.toBe(firstFullNode);

    rerender(
      <CompareToggle
        productTitle="Heritage Hoodie"
        pressed={true}
        count={1}
        max={4}
        copy={copyOf("en")}
        locale={htmlLang.en}
        onToggle={onToggle}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(status.textContent).toBe("Removed from compare");
  });

  it("keeps the file clean of class rule violations, em dashes, and catalog imports", () => {
    const source = readFileSync(path.join(import.meta.dirname, "compare-toggle.tsx"), "utf8");
    expect(findViolations(source)).toEqual([]);
    expect(source).not.toContain("\u2014");
    expect(source).toMatch(/^"use client";/m);
    expect(source).toContain('from "@shopblok/i18n/format"');
    expect(source).not.toMatch(/^import (?!type)[^;]*from "@shopblok\/i18n";/m);
  });
});
