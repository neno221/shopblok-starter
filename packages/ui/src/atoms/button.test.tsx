import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { Button, buttonVariants } from "./button";

describe("Button", () => {
  it("is a button named by its label, 32 px visually with a 44 px ::after hit area", () => {
    render(<Button>Add to cart</Button>);
    const button = screen.getByRole("button", { name: "Add to cart" });
    expect(button.className).toContain("min-h-8");
    expect(button.className).toContain("after:-inset-y-[7px]");
    expect(button.className).not.toContain("after:pointer-events-none");
    expect(button.getAttribute("data-slot")).toBe("button");
  });

  it("supports all shadcn/ui base-nova sizes with exact padding-box ::after 44 px hit areas", () => {
    expect(buttonVariants({ size: "xs" })).toContain("min-h-6");
    expect(buttonVariants({ size: "xs" })).toContain("after:-inset-y-[11px]");
    expect(buttonVariants({ size: "sm" })).toContain("min-h-7");
    expect(buttonVariants({ size: "sm" })).toContain("after:-inset-y-[9px]");
    expect(buttonVariants({ size: "default" })).toContain("min-h-8");
    expect(buttonVariants({ size: "default" })).toContain("after:-inset-y-[7px]");
    expect(buttonVariants({ size: "lg" })).toContain("min-h-9");
    expect(buttonVariants({ size: "lg" })).toContain("after:-inset-y-[5px]");
    expect(buttonVariants({ size: "icon-xs" })).toContain("size-6");
    expect(buttonVariants({ size: "icon-xs" })).toContain("after:-inset-[11px]");
    expect(buttonVariants({ size: "icon-sm" })).toContain("size-7");
    expect(buttonVariants({ size: "icon-sm" })).toContain("after:-inset-[9px]");
    expect(buttonVariants({ size: "icon" })).toContain("size-8");
    expect(buttonVariants({ size: "icon" })).toContain("after:-inset-[7px]");
    expect(buttonVariants({ size: "icon-lg" })).toContain("size-9");
    expect(buttonVariants({ size: "icon-lg" })).toContain("after:-inset-[5px]");
    expect(buttonVariants({ size: "icon" })).not.toContain("after:inset-x-0");
  });

  it("is reached with Tab, draws the Nova focus ring and fires on Enter and Space", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Pay</Button>);
    await user.tab();
    const button = screen.getByRole("button", { name: "Pay" });
    expect(document.activeElement).toBe(button);
    expect(button.className).toContain("focus-visible:ring-ring/50");
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("uses the destructive focus ring on destructive and destructive-solid variants", () => {
    render(
      <Button variant="destructive" aria-invalid>
        Remove
      </Button>,
    );
    const classes = screen.getByRole("button").className;
    expect(classes).toContain("focus-visible:ring-destructive/20");
    expect(classes).toContain("aria-invalid:ring-destructive/20");
    expect(buttonVariants({ variant: "destructive-solid" })).toContain(
      "bg-destructive text-destructive-solid-foreground",
    );
  });

  it("changes its fill on hover (default variant)", () => {
    render(<Button>Pay</Button>);
    expect(screen.getByRole("button").className).toContain("hover:bg-primary/80");
  });

  it("does nothing when disabled", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button disabled onClick={onClick}>
        Pay
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Pay" });
    expect(button).toHaveProperty("disabled", true);
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("marks an invalid state with the destructive border", () => {
    render(<Button aria-invalid="true">Pay</Button>);
    expect(screen.getByRole("button").className).toContain("aria-invalid:border-destructive");
  });

  it("draws tinted destructive and solid destructive-solid variants", () => {
    expect(buttonVariants({ variant: "destructive" })).toContain(
      "bg-destructive/10 text-destructive-foreground",
    );
    expect(buttonVariants({ variant: "destructive-solid" })).toContain(
      "bg-destructive text-destructive-solid-foreground",
    );
    expect(buttonVariants({ variant: "outline" })).not.toContain("shadow-xs");
  });

  it.each(longLabels)("wraps a long %s label instead of cutting it", (_locale, strings) => {
    render(<Button>{strings.action}</Button>);
    const button = screen.getByRole("button", { name: strings.action });
    expect(button.className).not.toMatch(CLIPPING_CLASSES);
  });
});
