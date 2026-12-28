import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLIPPING_CLASSES, longLabels } from "../test-support/long-labels";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./alert";

const source = readFileSync(path.join(import.meta.dirname, "alert.tsx"), "utf8");

describe("Alert", () => {
  it("is a server component: no 'use client' and no React hooks", () => {
    expect(source).not.toMatch(/^\s*["']use client["']/m);
    expect(source).not.toMatch(/\buse(?:Memo|State|Effect|Ref|Context)\b/);
  });

  it("renders with role=alert, logical positioning, and all subparts", () => {
    const { container } = render(
      <Alert className="custom-alert">
        <svg aria-hidden="true" />
        <AlertTitle>Heads up</AlertTitle>
        <AlertDescription>Shipping cut-off is 16:00.</AlertDescription>
        <AlertAction>
          <button type="button">Dismiss</button>
        </AlertAction>
      </Alert>,
    );

    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-slot")).toBe("alert");
    expect(alert.getAttribute("data-variant")).toBe("default");
    expect(alert.className).toContain("text-start");
    expect(alert.className).toContain("has-data-[slot=alert-action]:pe-18");
    expect(alert.className).toContain("custom-alert");
    expect(container.querySelector("[data-slot=alert-title]")?.textContent).toBe("Heads up");
    expect(container.querySelector("[data-slot=alert-description]")?.textContent).toBe(
      "Shipping cut-off is 16:00.",
    );
    const action = container.querySelector("[data-slot=alert-action]");
    expect(action?.className).toContain("end-2");
    expect(action?.className).not.toContain("right-2");
  });

  it.each([
    ["default", "bg-card"],
    ["destructive", "bg-destructive/10"],
    ["info", "bg-info/10"],
    ["success", "bg-success/10"],
    ["warning", "bg-warning/10"],
    ["invert", "bg-invert"],
  ] as const)("renders the %s variant with token classes", (variant, expectedClass) => {
    render(
      <Alert variant={variant}>
        <AlertTitle>Title</AlertTitle>
        <AlertDescription>Details</AlertDescription>
      </Alert>,
    );
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("data-variant")).toBe(variant);
    expect(alert.className).toContain(expectedClass);
    const description = alert.querySelector("[data-slot=alert-description]");
    expect(description?.className).toContain(
      "group-data-[variant=destructive]/alert:text-destructive-foreground/90",
    );
    expect(description?.className).toContain(
      "group-data-[variant=info]/alert:text-info-foreground/90",
    );
    expect(description?.className).toContain(
      "group-data-[variant=success]/alert:text-success-foreground/90",
    );
    expect(description?.className).toContain(
      "group-data-[variant=warning]/alert:text-warning-foreground/90",
    );
    expect(description?.className).toContain(
      "group-data-[variant=invert]/alert:text-invert-foreground/90",
    );
  });

  it("allows callers to override role (e.g. role=status)", () => {
    render(
      <Alert variant="info" role="status">
        <AlertTitle>Saved</AlertTitle>
      </Alert>,
    );
    expect(screen.getByRole("status").getAttribute("data-variant")).toBe("info");
  });

  it.each(longLabels)(
    "lets long %s titles and descriptions wrap without clipping classes",
    (_locale, strings) => {
      const { container } = render(
        <Alert variant="warning">
          <AlertTitle>{strings.productName}</AlertTitle>
          <AlertDescription>{strings.helpText}</AlertDescription>
        </Alert>,
      );
      expect(screen.getByText(strings.productName)).toBeTruthy();
      expect(screen.getByText(strings.helpText)).toBeTruthy();
      for (const element of container.querySelectorAll("[data-slot^=alert]")) {
        expect(element.className).not.toMatch(CLIPPING_CLASSES);
      }
    },
  );
});
