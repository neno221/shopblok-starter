import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from "./item";

const source = readFileSync(path.join(import.meta.dirname, "item.tsx"), "utf8");

describe("Item", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders all item subparts inside an ItemGroup with a separator", () => {
    const { container } = render(
      <ItemGroup>
        <Item variant="outline" size="sm">
          <ItemHeader>Header</ItemHeader>
          <ItemMedia variant="icon">
            <svg aria-hidden="true" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Express delivery</ItemTitle>
            <ItemDescription>Arrives tomorrow.</ItemDescription>
          </ItemContent>
          <ItemActions>
            <button type="button">Select</button>
          </ItemActions>
          <ItemFooter>Footer</ItemFooter>
        </Item>
        <ItemSeparator />
        <Item variant="muted" size="xs">
          <ItemMedia variant="image">
            <img src="/thumb.png" alt="Thumbnail" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Pickup</ItemTitle>
          </ItemContent>
        </Item>
      </ItemGroup>,
    );

    expect(container.querySelector("[data-slot=item-group]")).toBeTruthy();
    const items = container.querySelectorAll("[data-slot=item]");
    expect(items).toHaveLength(2);
    expect(items[0]?.getAttribute("data-variant")).toBe("outline");
    expect(items[0]?.getAttribute("data-size")).toBe("sm");
    expect(items[0]?.className).toContain("border-border");
    expect(items[1]?.getAttribute("data-variant")).toBe("muted");
    expect(items[1]?.getAttribute("data-size")).toBe("xs");
    expect(items[1]?.className).toContain("bg-muted/50");

    const media = container.querySelectorAll("[data-slot=item-media]");
    expect(media[0]?.getAttribute("data-variant")).toBe("icon");
    expect(media[1]?.getAttribute("data-variant")).toBe("image");

    expect(container.querySelector("[data-slot=item-header]")?.textContent).toBe("Header");
    expect(container.querySelector("[data-slot=item-content]")).toBeTruthy();
    expect(container.querySelector("[data-slot=item-title]")?.textContent).toBe("Express delivery");
    expect(container.querySelector("[data-slot=item-description]")?.className).toContain(
      "text-start",
    );
    expect(container.querySelector("[data-slot=item-actions]")).toBeTruthy();
    expect(container.querySelector("[data-slot=item-footer]")?.textContent).toBe("Footer");
    const separator = container.querySelector("[data-slot=item-separator]");
    expect(separator?.getAttribute("data-orientation")).toBe("horizontal");
    expect(separator?.className).toContain("my-2");
  });

  it("defaults Item to default variant/size and ItemMedia to default variant", () => {
    const { container } = render(
      <Item>
        <ItemMedia>A</ItemMedia>
        <ItemContent>
          <ItemTitle>Default item</ItemTitle>
        </ItemContent>
      </Item>,
    );
    const item = container.querySelector("[data-slot=item]");
    expect(item?.getAttribute("data-variant")).toBe("default");
    expect(item?.getAttribute("data-size")).toBe("default");
    expect(item?.className).toContain("border-transparent");
    expect(container.querySelector("[data-slot=item-media]")?.getAttribute("data-variant")).toBe(
      "default",
    );
  });

  it.each(longLabels)(
    "lets long %s text wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <Item>
          <ItemContent>
            <ItemTitle>{strings.productName}</ItemTitle>
            <ItemDescription>{strings.helpText}</ItemDescription>
          </ItemContent>
        </Item>,
      );
      expect(screen.getByText(strings.productName)).toBeTruthy();
      expect(screen.getByText(strings.helpText)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=item]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
