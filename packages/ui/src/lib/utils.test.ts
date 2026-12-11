import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn (clsx + extendTailwindMerge)", () => {
  it("merges conflicting spacing and sizing utilities in caller-wins order", () => {
    expect(cn("px-4 py-2", "px-2")).toBe("py-2 px-2");
    expect(cn("p-4", "px-2")).toBe("p-4 px-2");
    expect(cn("px-2", "p-4")).toBe("p-4");
  });

  it("handles conditional clsx objects, arrays, and falsy inputs", () => {
    const isHidden = false;
    expect(
      cn("flex", isHidden && "hidden", ["gap-2", { "gap-4": true, rounded: false }], null),
    ).toBe("flex gap-4");
  });

  it("resolves custom text-2xs font-size conflicts without colliding with text colors", () => {
    expect(cn("text-sm", "text-2xs")).toBe("text-2xs");
    expect(cn("text-2xs", "text-sm")).toBe("text-sm");
    expect(cn("text-2xs", "text-ink")).toBe("text-2xs text-ink");
    expect(cn("text-ink", "text-2xs")).toBe("text-ink text-2xs");
    expect(cn("text-2xs", "text-muted-foreground")).toBe("text-2xs text-muted-foreground");
    expect(cn("text-foreground", "text-muted-foreground")).toBe("text-muted-foreground");
  });

  it("merges CSS-variable z-index tokens (z-(--z-*)) and numeric z-* classes", () => {
    expect(cn("z-(--z-popover)", "z-(--z-modal)")).toBe("z-(--z-modal)");
    expect(cn("z-(--z-modal)", "z-(--z-popover)")).toBe("z-(--z-popover)");
    expect(cn("z-50", "z-(--z-popover)")).toBe("z-(--z-popover)");
    expect(cn("z-(--z-header)", "z-10")).toBe("z-10");
  });

  it("merges custom container, easing, and CSS-variable duration tokens", () => {
    expect(cn("max-w-page", "max-w-md")).toBe("max-w-md");
    expect(cn("max-w-md", "max-w-page")).toBe("max-w-page");
    expect(cn("max-w-prose", "max-w-xl")).toBe("max-w-xl");
    expect(cn("ease-in", "ease-standard")).toBe("ease-standard");
    expect(cn("ease-standard", "ease-out")).toBe("ease-out");
    expect(cn("duration-150", "duration-(--duration-base)")).toBe("duration-(--duration-base)");
    expect(cn("duration-(--duration-base)", "duration-0")).toBe("duration-0");
  });

  it("preserves distinct custom header variants while merging identical modifiers", () => {
    expect(cn("header-solid:bg-background", "header-clear:bg-transparent")).toBe(
      "header-solid:bg-background header-clear:bg-transparent",
    );
    expect(cn("header-solid:bg-background", "header-solid:bg-primary")).toBe(
      "header-solid:bg-primary",
    );
  });
});
