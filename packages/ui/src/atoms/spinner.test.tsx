import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { longLabels } from "../test-support/long-labels";
import { Spinner } from "./spinner";

describe("Spinner", () => {
  it("is a status with a visually hidden text node and stops spinning under reduced motion", () => {
    render(<Spinner label="Wird geladen" />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Wird geladen");
    const svg = status.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("class")).toContain("motion-reduce:animate-none");
  });

  it("renders a plain decorative svg without a live region when aria-hidden is true", () => {
    const { container } = render(<Spinner aria-hidden="true" label="Saving…" />);
    expect(screen.queryByRole("status")).toBeNull();
    const svg = container.querySelector("svg[data-slot=spinner]");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("class")).toContain("motion-reduce:animate-none");
    expect(container.textContent).toBe("");
  });

  it("requires the label", () => {
    // @ts-expect-error -- `label` is required (D30: atoms take every string as a prop).
    render(<Spinner />);
  });

  it.each(longLabels)("takes a long %s label", (_locale, strings) => {
    render(<Spinner label={strings.helpText} />);
    expect(screen.getByRole("status").textContent).toBe(strings.helpText);
  });
});
