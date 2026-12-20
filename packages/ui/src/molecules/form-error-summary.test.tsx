// Ours (S6): unit tests for FormErrorSummary — empty state, role="alert", progressive anchor links,
// focus management on mount and focusKey updates, and autoFocus modes.
import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { FormErrorSummary } from "./form-error-summary";

describe("FormErrorSummary", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("renders nothing when errors is empty", () => {
    const { container } = render(
      <FormErrorSummary heading="Please fix the following:" errors={[]} />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders a role='alert' summary with anchor links to each invalid field and focuses on mount", () => {
    render(
      <FormErrorSummary
        heading="Please fix the following:"
        errors={[
          { id: "main-email", message: "Enter a valid email address." },
          { id: "main-password", message: "Password is required." },
        ]}
      />,
    );

    const summary = screen.getByRole("alert");
    expect(summary.getAttribute("data-slot")).toBe("form-error-summary");
    expect(summary.tabIndex).toBe(-1);
    expect(within(summary).getByText("Please fix the following:")).toBeTruthy();

    const links = within(summary).getAllByRole("link");
    expect(links.map((link) => [link.getAttribute("href"), link.textContent])).toEqual([
      ["#main-email", "Enter a valid email address."],
      ["#main-password", "Password is required."],
    ]);
    expect(document.activeElement).toBe(summary);
  });

  it("re-focuses when focusKey changes even with identical errors, and stays quiet when unchanged", () => {
    const errors = [{ id: "main-email", message: "Enter a valid email address." }];
    const { rerender } = render(
      <div>
        <FormErrorSummary heading="Please fix the following:" errors={errors} focusKey="flash-1" />
        <input id="main-email" type="email" />
      </div>,
    );

    const summary = screen.getByRole("alert");
    const input = document.getElementById("main-email") as HTMLInputElement;
    expect(document.activeElement).toBe(summary);

    input.focus();
    expect(document.activeElement).toBe(input);

    // Same focusKey and errors: should not steal focus back from the input.
    rerender(
      <div>
        <FormErrorSummary heading="Please fix the following:" errors={errors} focusKey="flash-1" />
        <input id="main-email" type="email" />
      </div>,
    );
    expect(document.activeElement).toBe(input);

    // New focusKey (repeat invalid submit with identical errors): moves focus back to summary.
    rerender(
      <div>
        <FormErrorSummary heading="Please fix the following:" errors={errors} focusKey="flash-2" />
        <input id="main-email" type="email" />
      </div>,
    );
    expect(document.activeElement).toBe(summary);
  });

  it("respects autoFocus={false} and autoFocus='flash' without stealing focus in resting states", () => {
    const errors = [{ id: "main-email", message: "Enter a valid email address." }];
    const { rerender } = render(
      <div>
        <button type="button">Other</button>
        <FormErrorSummary heading="Please fix the following:" errors={errors} autoFocus={false} />
      </div>,
    );
    const button = screen.getByRole("button", { name: "Other" });
    button.focus();
    expect(document.activeElement).toBe(button);

    // autoFocus="flash" without focusKey or ?f= does not steal focus (resting DS stories).
    rerender(
      <div>
        <button type="button">Other</button>
        <FormErrorSummary heading="Please fix the following:" errors={errors} autoFocus="flash" />
      </div>,
    );
    expect(document.activeElement).toBe(button);

    // With focusKey, autoFocus="flash" focuses the summary.
    rerender(
      <div>
        <button type="button">Other</button>
        <FormErrorSummary
          heading="Please fix the following:"
          errors={errors}
          focusKey="flash-1"
          autoFocus="flash"
        />
      </div>,
    );
    expect(document.activeElement).toBe(screen.getByRole("alert"));
  });

  it("focuses with autoFocus='flash' when URL carries ?f= flash token", () => {
    window.history.replaceState(null, "", "/us/login?f=url-flash-1");
    render(
      <FormErrorSummary
        heading="Please fix the following:"
        errors={[{ id: "main-email", message: "Enter a valid email address." }]}
        autoFocus="flash"
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole("alert"));
  });

  it("renders progressive anchor HTML without JavaScript", () => {
    const html = renderToStaticMarkup(
      <FormErrorSummary
        heading="Please fix the following:"
        errors={[{ id: "main-email", message: "Enter a valid email address." }]}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('href="#main-email"');
    expect(html).toContain("Please fix the following:");
  });
});
