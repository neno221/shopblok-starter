import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty";

const source = readFileSync(path.join(import.meta.dirname, "empty.tsx"), "utf8");

describe("Empty", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders every slot with its data-slot attribute and icon media variant", () => {
    const { container } = render(
      <Empty className="custom-empty">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <svg aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Your cart is empty</EmptyTitle>
          <EmptyDescription>Add items to begin checkout.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <a href="/products">Browse products</a>
        </EmptyContent>
      </Empty>,
    );

    const empty = container.querySelector("[data-slot=empty]");
    expect(empty?.className).toContain("border-dashed");
    expect(empty?.className).toContain("border-border");
    expect(empty?.className).toContain("custom-empty");
    expect(container.querySelector("[data-slot=empty-header]")).toBeTruthy();

    const media = container.querySelector("[data-slot=empty-media]");
    expect(media?.getAttribute("data-variant")).toBe("icon");
    expect(media?.className).toContain("bg-muted");
    expect(media?.className).toContain("size-8");

    expect(container.querySelector("[data-slot=empty-title]")?.textContent).toBe(
      "Your cart is empty",
    );
    expect(container.querySelector("[data-slot=empty-description]")?.textContent).toBe(
      "Add items to begin checkout.",
    );
    expect(container.querySelector("[data-slot=empty-content]")).toBeTruthy();
  });

  it("defaults EmptyMedia to the transparent default variant", () => {
    const { container } = render(
      <Empty>
        <EmptyMedia>
          <span>Illustration</span>
        </EmptyMedia>
      </Empty>,
    );
    const media = container.querySelector("[data-slot=empty-media]");
    expect(media?.getAttribute("data-variant")).toBe("default");
    expect(media?.className).toContain("bg-transparent");
  });

  it.each(longLabels)(
    "lets long %s text wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{strings.productName}</EmptyTitle>
            <EmptyDescription>{strings.helpText}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{strings.errorText}</EmptyContent>
        </Empty>,
      );
      expect(screen.getByText(strings.productName)).toBeTruthy();
      expect(screen.getByText(strings.helpText)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=empty]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
