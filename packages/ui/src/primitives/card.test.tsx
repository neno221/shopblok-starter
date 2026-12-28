import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

const source = readFileSync(path.join(import.meta.dirname, "card.tsx"), "utf8");

describe("Card", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders every slot with its data-slot attribute and default size", () => {
    const { container } = render(
      <Card className="custom-card">
        <CardHeader>
          <CardTitle>Order summary</CardTitle>
          <CardDescription>Updated a moment ago.</CardDescription>
          <CardAction>
            <button type="button">Edit</button>
          </CardAction>
        </CardHeader>
        <CardContent>2 items</CardContent>
        <CardFooter>Total €48</CardFooter>
      </Card>,
    );

    const card = container.querySelector("[data-slot=card]");
    expect(card?.getAttribute("data-size")).toBe("default");
    expect(card?.className).toContain("bg-card");
    expect(card?.className).toContain("custom-card");
    expect(container.querySelector("[data-slot=card-header]")).toBeTruthy();
    expect(container.querySelector("[data-slot=card-title]")?.textContent).toBe("Order summary");
    expect(container.querySelector("[data-slot=card-description]")?.textContent).toBe(
      "Updated a moment ago.",
    );
    expect(container.querySelector("[data-slot=card-action]")).toBeTruthy();
    expect(container.querySelector("[data-slot=card-content]")?.textContent).toBe("2 items");
    expect(container.querySelector("[data-slot=card-footer]")?.className).toContain("bg-muted/50");
  });

  it("sets data-size=sm for compact cards", () => {
    const { container } = render(<Card size="sm">Compact</Card>);
    const card = container.querySelector("[data-slot=card]");
    expect(card?.getAttribute("data-size")).toBe("sm");
    expect(card?.className).toContain("data-[size=sm]:gap-3");
    expect(card?.className).toContain("data-[size=sm]:py-3");
  });

  it.each(longLabels)(
    "lets long %s text wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <Card>
          <CardHeader>
            <CardTitle>{strings.productName}</CardTitle>
            <CardDescription>{strings.helpText}</CardDescription>
          </CardHeader>
          <CardContent>{strings.fieldLabel}</CardContent>
          <CardFooter>{strings.errorText}</CardFooter>
        </Card>,
      );

      expect(screen.getByText(strings.productName)).toBeTruthy();
      expect(screen.getByText(strings.helpText)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=card]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
