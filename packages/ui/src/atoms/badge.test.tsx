import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { Badge, badgeVariants } from "./badge";

describe("Badge", () => {
  it("is a span with its text", () => {
    render(<Badge>New</Badge>);
    const badge = screen.getByText("New");
    expect(badge.tagName).toBe("SPAN");
    expect(badge.getAttribute("data-slot")).toBe("badge");
  });

  it("renders as a link when given one, with the hover and Nova focus ring", () => {
    // eslint-disable-next-line jsx-a11y/anchor-has-content -- Base UI render prop injects Badge children into the anchor
    render(<Badge render={<a href="/sale" />}>Sale</Badge>);
    const link = screen.getByRole("link", { name: "Sale" });
    expect(link.getAttribute("href")).toBe("/sale");
    expect(link.className).toContain("[a]:hover:bg-primary/80");
    expect(link.className).toContain("focus-visible:ring-ring/50");
  });

  it("supports shadcn/ui base-nova solid, light, and outline tone variants", () => {
    expect(badgeVariants({ variant: "destructive" })).toContain(
      "bg-destructive/10 text-destructive-foreground",
    );
    expect(badgeVariants({ variant: "destructive-solid" })).toContain(
      "bg-destructive text-destructive-solid-foreground",
    );
    expect(badgeVariants({ variant: "success" })).toContain(
      "bg-success text-success-solid-foreground",
    );
    expect(badgeVariants({ variant: "success-light" })).toContain(
      "border-success/15 bg-success/10 text-success-foreground",
    );
    expect(badgeVariants({ variant: "info-outline" })).toContain(
      "border-info/30 bg-transparent text-info-foreground",
    );
    expect(badgeVariants({ variant: "invert" })).toContain("bg-invert text-invert-foreground");
  });

  it("supports size and radius axes (defaulting to full pill)", () => {
    expect(badgeVariants({})).toContain("rounded-full");
    expect(badgeVariants({ radius: "default" })).toContain("rounded-sm");
    expect(badgeVariants({ size: "xs" })).toContain("min-h-4.5");
    expect(badgeVariants({ size: "xs" })).toContain("leading-none");
    expect(badgeVariants({ size: "sm" })).toContain("min-h-5");
    expect(badgeVariants({ size: "sm" })).toContain("leading-none");
    expect(badgeVariants({ size: "default" })).toContain("leading-none");
    expect(badgeVariants({ size: "lg" })).toContain("min-h-6");
    expect(badgeVariants({ size: "xl" })).toContain("min-h-7");
    expect(badgeVariants({ size: "xl" })).toContain("py-0.5");
  });

  it.each(longLabels)("wraps a long %s text instead of cutting it", (_locale, strings) => {
    render(<Badge>{strings.action}</Badge>);
    const badge = screen.getByText(strings.action);
    expect(badge.className).not.toMatch(CLIPPING_CLASSES);
    expect(badge.className).toContain("min-h-5");
  });
});
