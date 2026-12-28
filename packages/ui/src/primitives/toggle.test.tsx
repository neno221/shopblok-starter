import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { BoldIcon } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { Toggle, toggleVariants } from "./toggle";

const source = readFileSync(path.join(import.meta.dirname, "toggle.tsx"), "utf8");

describe("Toggle", () => {
  it("is not a client component: no state and no events in the file, and toggleVariants stays callable from both kinds", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
  });

  it("is a button with aria-pressed, named by its content, Nova min-h-8 with 44 px vertical hit area (D32)", () => {
    render(<Toggle>Bold</Toggle>);
    const toggle = screen.getByRole("button", { name: "Bold" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.className).toContain("min-h-8");
    expect(toggle.className).toContain("min-w-8");
    expect(toggle.className).toContain("after:-inset-y-[7px]");
    expect(toggle.getAttribute("data-slot")).toBe("toggle");
  });

  it("can be named by an aria-label when it holds only an icon", () => {
    render(
      <Toggle aria-label="Bold">
        <BoldIcon aria-hidden="true" />
      </Toggle>,
    );
    expect(screen.getByRole("button", { name: "Bold" }).className).toContain("min-w-8");
  });

  it("provides Nova sm, default, and lg sizes with 44 px vertical ::after hit areas (D32)", () => {
    expect(toggleVariants({ size: "sm" })).toContain("min-h-7");
    expect(toggleVariants({ size: "sm" })).toContain("after:-inset-y-[9px]");
    expect(toggleVariants({ size: "default" })).toContain("min-h-8");
    expect(toggleVariants({ size: "default" })).toContain("after:-inset-y-[7px]");
    expect(toggleVariants({ size: "lg" })).toContain("min-h-9");
    expect(toggleVariants({ size: "lg" })).toContain("min-w-9");
    expect(toggleVariants({ size: "lg" })).toContain("after:-inset-y-[5px]");
  });

  it("toggles with a click, Space and Enter, and tells the change", async () => {
    const onPressedChange = vi.fn();
    const user = userEvent.setup();
    render(<Toggle onPressedChange={onPressedChange}>Bold</Toggle>);
    await user.tab();
    const toggle = screen.getByRole("button", { name: "Bold" });
    expect(document.activeElement).toBe(toggle);
    await user.keyboard(" ");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await user.keyboard("{Enter}");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    await user.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(onPressedChange.mock.calls.map(([pressed]) => pressed)).toEqual([true, false, true]);
  });

  it("does nothing when disabled", async () => {
    const onPressedChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Toggle disabled onPressedChange={onPressedChange}>
        Bold
      </Toggle>,
    );
    await user.click(screen.getByRole("button", { name: "Bold" }));
    expect(onPressedChange).not.toHaveBeenCalled();
  });

  it("marks the pressed state with the primary fill (3:1 or more), not the kit's 1.1:1 muted", () => {
    render(<Toggle defaultPressed>Bold</Toggle>);
    const toggle = screen.getByRole("button", { name: "Bold" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.className).toContain("aria-pressed:bg-primary");
    expect(toggle.className).toContain("aria-pressed:text-primary-foreground");
    // Hovering a pressed toggle keeps its text readable on the filled background.
    expect(toggle.className).toContain("aria-pressed:hover:bg-primary/80");
    expect(toggle.className).toContain("aria-pressed:hover:text-primary-foreground");
    expect(toggle.className).not.toContain("aria-pressed:bg-muted");
  });

  it("draws the Nova focus ring and marks invalid by its border alone", () => {
    render(
      <Toggle aria-invalid="true" variant="outline">
        Bold
      </Toggle>,
    );
    const classes = screen.getByRole("button", { name: "Bold" }).className;
    expect(classes).toContain("focus-visible:ring-ring/50");
    expect(classes).toContain("aria-invalid:border-destructive");
    expect(classes).not.toMatch(/(?:^|[\s:])dark:/);
    expect(classes).toContain("border-input");
  });

  it("pads an icon on the logical side", () => {
    expect(toggleVariants()).toContain("has-data-[icon=inline-end]:pe-2");
    expect(toggleVariants()).toContain("has-data-[icon=inline-start]:ps-2");
  });

  it.each(longLabels)("wraps a long %s label instead of cutting it", (_locale, strings) => {
    render(<Toggle>{strings.toggleLabel}</Toggle>);
    const toggle = screen.getByRole("button", { name: strings.toggleLabel });
    expect(toggle.className).not.toMatch(CLIPPING_CLASSES);
    expect(toggle.className).toContain("min-h-8");
  });
});
