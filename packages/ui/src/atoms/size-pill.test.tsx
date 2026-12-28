import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { SizePill } from "./size-pill";

describe("SizePill", () => {
  it("is a rectangular button tile named by its text with a 44 px vertical ::after hit area", () => {
    render(<SizePill>M</SizePill>);
    const pill = screen.getByRole("button", { name: "M" });
    expect(pill.className).toContain("min-h-9");
    expect(pill.className).toContain("min-w-12");
    expect(pill.className).toContain("rounded-lg");
    expect(pill.className).toContain("after:-inset-y-[5px]");
    expect(pill.getAttribute("aria-pressed")).toBe("false");
  });

  it("marks the selected one with aria-pressed and a solid fill", () => {
    render(<SizePill selected>M</SizePill>);
    const pill = screen.getByRole("button", { name: "M" });
    expect(pill.getAttribute("aria-pressed")).toBe("true");
    expect(pill.className).toContain("data-selected:bg-primary");
  });

  it("strikes an unavailable size through, says so, and can still be reached", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <SizePill unavailable unavailableLabel="Unavailable" onClick={onClick}>
        XL
      </SizePill>,
    );
    const pill = screen.getByRole("button", { name: /^XL\s*,\s*Unavailable$/ });
    expect(pill.className).toContain("data-unavailable:line-through");
    expect(pill.className).toContain("data-unavailable:not-data-selected:border-dashed");
    expect(pill.className).not.toContain("opacity-45");
    expect(pill.getAttribute("data-unavailable")).toBe("");
    await user.tab();
    expect(document.activeElement).toBe(pill);
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps the fill's foreground when selected and unavailable (muted on black is 4.24:1)", () => {
    render(
      <SizePill selected unavailable unavailableLabel="Unavailable">
        XL
      </SizePill>,
    );
    const classes = screen.getByRole("button").className.split(" ");
    expect(classes).toContain("data-unavailable:not-data-selected:text-muted-foreground");
    expect(classes).not.toContain("data-unavailable:text-muted-foreground");
  });

  it("drops aria-pressed when it is given a role, which only a button may carry (VariantSelector)", () => {
    render(
      <SizePill selected role="radio" aria-checked>
        M
      </SizePill>,
    );
    const radio = screen.getByRole("radio", { name: "M" });
    expect(radio.hasAttribute("aria-pressed")).toBe(false);
    expect(radio.getAttribute("aria-checked")).toBe("true");
    // The fill still follows `selected`.
    expect(radio.getAttribute("data-selected")).toBe("");
  });

  it("keeps aria-pressed for the button role", () => {
    render(
      <SizePill selected role="button">
        M
      </SizePill>,
    );
    expect(screen.getByRole("button", { name: "M" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("needs unavailableLabel when unavailable", () => {
    // @ts-expect-error -- without its label the sold-out state would be a line alone (WCAG 1.4.1).
    render(<SizePill unavailable>XL</SizePill>);
  });

  it("does nothing when disabled", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <SizePill disabled onClick={onClick}>
        S
      </SizePill>,
    );
    await user.click(screen.getByRole("button", { name: "S" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("draws the Nova focus ring when focused", () => {
    render(<SizePill>M</SizePill>);
    const classes = screen.getByRole("button", { name: "M" }).className;
    expect(classes).toContain("focus-visible:ring-ring/50");
  });

  it.each(longLabels)("wraps a long %s label instead of cutting it", (_locale, strings) => {
    render(<SizePill>{strings.optionLabel}</SizePill>);
    const pill = screen.getByRole("button", { name: strings.optionLabel });
    expect(pill.className).not.toMatch(CLIPPING_CLASSES);
    expect(pill.className).toContain("min-h-9");
  });
});
