import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import {
  Frame,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "./frame";

const source = readFileSync(path.join(import.meta.dirname, "frame.tsx"), "utf8");

describe("Frame", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders default variant, spacing, and all frame subparts", () => {
    const { container } = render(
      <Frame className="custom-frame">
        <FrameHeader>
          <FrameTitle>Shipping details</FrameTitle>
          <FrameDescription>Choose a delivery method.</FrameDescription>
        </FrameHeader>
        <FramePanel>Standard shipping</FramePanel>
        <FrameFooter>Free over €50</FrameFooter>
      </Frame>,
    );

    const frame = container.querySelector("[data-slot=frame]");
    expect(frame?.getAttribute("data-variant")).toBe("default");
    expect(frame?.getAttribute("data-spacing")).toBe("default");
    expect(frame?.getAttribute("data-stacked")).toBeNull();
    expect(frame?.getAttribute("data-dense")).toBeNull();
    expect(frame?.className).toContain("bg-muted/50");
    expect(frame?.className).toContain("custom-frame");
    expect(frame?.className).toContain("gap-[3px]");
    expect(container.querySelector("[data-slot=frame-header]")).toBeTruthy();
    expect(container.querySelector("[data-slot=frame-title]")?.textContent).toBe(
      "Shipping details",
    );
    expect(container.querySelector("[data-slot=frame-description]")?.textContent).toBe(
      "Choose a delivery method.",
    );
    expect(container.querySelector("[data-slot=frame-panel]")?.className).toContain(
      "rounded-(--frame-panel-radius)",
    );
    expect(container.querySelector("[data-slot=frame-footer]")?.textContent).toBe("Free over €50");
  });

  it("supports ghost variant and sm/lg spacing", () => {
    const { container, rerender } = render(
      <Frame variant="ghost" spacing="sm">
        <FramePanel>One</FramePanel>
      </Frame>,
    );
    let frame = container.querySelector("[data-slot=frame]");
    expect(frame?.getAttribute("data-variant")).toBe("ghost");
    expect(frame?.getAttribute("data-spacing")).toBe("sm");
    expect(frame?.className).toContain("border-transparent");
    expect(frame?.className).toContain("bg-transparent");
    expect(frame?.className).toContain("gap-0.5");

    rerender(
      <Frame spacing="lg">
        <FramePanel>Two</FramePanel>
      </Frame>,
    );
    frame = container.querySelector("[data-slot=frame]");
    expect(frame?.className).toContain("gap-2");
  });

  it("supports stacked and dense modes overriding gap and padding", () => {
    const { container } = render(
      <Frame spacing="lg" stacked dense>
        <FramePanel>First</FramePanel>
        <FramePanel>Second</FramePanel>
      </Frame>,
    );
    const frame = container.querySelector("[data-slot=frame]");
    expect(frame?.getAttribute("data-stacked")).toBe("true");
    expect(frame?.getAttribute("data-dense")).toBe("true");
    expect(frame?.className).toContain("gap-0");
    expect(frame?.className).not.toContain("gap-2");
    expect(frame?.className).toContain("p-0");
    expect(frame?.className).not.toContain("p-[3px]");
    expect(frame?.className).toContain("[--frame-px:0px]");
    expect(frame?.className).toContain("[--frame-py:0px]");
    expect(frame?.className).toContain(
      "[&>[data-slot=frame-panel]+[data-slot=frame-panel]]:border-t-0",
    );
  });

  it.each(longLabels)(
    "lets long %s text wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <Frame>
          <FrameHeader>
            <FrameTitle>{strings.productName}</FrameTitle>
            <FrameDescription>{strings.helpText}</FrameDescription>
          </FrameHeader>
          <FramePanel>{strings.fieldLabel}</FramePanel>
          <FrameFooter>{strings.errorText}</FrameFooter>
        </Frame>,
      );
      expect(screen.getByText(strings.productName)).toBeTruthy();
      expect(screen.getByText(strings.helpText)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=frame]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
