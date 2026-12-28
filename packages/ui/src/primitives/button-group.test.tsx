import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { ButtonGroup, ButtonGroupSeparator, ButtonGroupText } from "./button-group";

const source = readFileSync(path.join(import.meta.dirname, "button-group.tsx"), "utf8");

describe("ButtonGroup", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders horizontal group by default with logical border and radius classes", () => {
    const { container } = render(
      <ButtonGroup className="custom-group">
        <button type="button">One</button>
        <ButtonGroupSeparator />
        <ButtonGroupText>EUR</ButtonGroupText>
        <button type="button">Two</button>
      </ButtonGroup>,
    );

    const group = screen.getByRole("group");
    expect(group.getAttribute("data-slot")).toBe("button-group");
    expect(group.getAttribute("data-orientation")).toBe("horizontal");
    expect(group.className).toContain("[&>*:not(:first-child)]:rounded-s-none");
    expect(group.className).toContain("[&>*:not(:first-child)]:border-s-0");
    expect(group.className).toContain("[&>*:not(:last-child)]:rounded-e-none");
    expect(group.className).toContain("custom-group");

    const separator = container.querySelector("[data-slot=button-group-separator]");
    expect(separator?.getAttribute("data-orientation")).toBe("vertical");
    expect(separator?.className).toContain("bg-border");

    const text = container.querySelector("[data-slot=button-group-text]");
    expect(text?.textContent).toBe("EUR");
    expect(text?.className).toContain("bg-muted");
  });

  it("renders vertical orientation with flex-col and vertical separator override", () => {
    const { container } = render(
      <ButtonGroup orientation="vertical">
        <button type="button">Top</button>
        <ButtonGroupSeparator orientation="horizontal" />
        <button type="button">Bottom</button>
      </ButtonGroup>,
    );

    const group = screen.getByRole("group");
    expect(group.getAttribute("data-orientation")).toBe("vertical");
    expect(group.className).toContain("flex-col");
    expect(group.className).toContain("[&>*:not(:first-child)]:rounded-t-none");
    expect(group.className).toContain("[&>*:not(:first-child)]:border-t-0");
    expect(group.className).toContain("[&>*:not(:last-child)]:rounded-b-none");

    const separator = container.querySelector("[data-slot=button-group-separator]");
    expect(separator?.getAttribute("data-orientation")).toBe("horizontal");
  });

  it.each(longLabels)(
    "lets long %s text wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <ButtonGroup>
          <ButtonGroupText>{strings.fieldLabel}</ButtonGroupText>
        </ButtonGroup>,
      );
      expect(screen.getByText(strings.fieldLabel)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=button-group]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
