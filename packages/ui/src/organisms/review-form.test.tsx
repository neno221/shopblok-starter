import { catalogs } from "@shopblok/i18n";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { longLabels } from "../test-support/long-labels";
import { ReviewForm, reviewFormCopy } from "./review-form";

const copy = reviewFormCopy(catalogs.en);

describe("ReviewForm", () => {
  it("renders native form fields with upfront limits, D160 policy link, and optional challenge", () => {
    const { container } = render(
      <ReviewForm
        productId="prod_1"
        policy={{ href: "/us/how-we-check-reviews" }}
        copy={copy}
        locale="en-US"
        action="/us/products/hoodie/review"
        challenge={<div data-testid="turnstile-slot" />}
      />,
    );

    const form = container.querySelector('[data-slot="review-form"]') as HTMLFormElement;
    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBe("/us/products/hoodie/review");
    expect(screen.getByRole("radiogroup", { name: "Overall rating" })).toBeTruthy();

    const title = screen.getByLabelText(/Review title/) as HTMLInputElement;
    expect(title.maxLength).toBe(120);
    expect(title.required).toBe(false);
    expect(title.hasAttribute("data-truncate")).toBe(true);

    const body = screen.getByLabelText("Your review") as HTMLTextAreaElement;
    expect(body.required).toBe(true);
    expect(body.minLength).toBe(20);
    expect(body.maxLength).toBe(4000);
    expect(screen.getByText("20 to 4,000 characters.")).toBeTruthy();

    const policyLink = screen.getByRole("link", { name: "How we check reviews" });
    expect(policyLink.getAttribute("href")).toBe("/us/how-we-check-reviews");
    expect(screen.getByTestId("turnstile-slot")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit review" })).toBeTruthy();
  });

  it("preserves flash values, field errors, form error summary, and form-level rate-limit error", () => {
    const { container } = render(
      <ReviewForm
        productId="prod_1"
        fieldIdPrefix="rev"
        values={{ rating: 4, title: "Too brief", body: "Short" }}
        errors={{
          form: "too-many",
          retryAfter: 125,
          fields: { rating: "required", title: "long", body: "short" },
        }}
        focusKey="flash-review-1"
        copy={copy}
        locale="en-US"
      />,
    );

    const formAlert = container.querySelector('[data-slot="review-form-error"]') as HTMLElement;
    expect(formAlert.getAttribute("role")).toBe("alert");
    expect(formAlert.textContent).toContain("3 minutes");

    const summary = container.querySelector('[data-slot="form-error-summary"]') as HTMLElement;
    expect(summary.getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(summary);
    expect(within(summary).getByText(catalogs.en.molecules.formErrorSummary.heading)).toBeTruthy();
    const summaryLinks = within(summary).getAllByRole("link");
    expect(summaryLinks.map((link) => [link.getAttribute("href"), link.textContent])).toEqual([
      ["#rev-rating-1", "Choose a rating from 1 to 5 stars."],
      ["#rev-title", "Use at most 120 characters."],
      ["#rev-body", "Use at least 20 characters."],
    ]);
    for (const link of summaryLinks) {
      expect(document.getElementById(link.getAttribute("href")?.slice(1) ?? "")).toBeTruthy();
    }

    expect(container.querySelector('[data-slot="rating-input-error"]')?.textContent).toBe(
      "Choose a rating from 1 to 5 stars.",
    );
    expect((screen.getByRole("radio", { name: "4 stars" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Review title/) as HTMLInputElement).value).toBe("Too brief");
    expect((screen.getByLabelText("Your review") as HTMLTextAreaElement).value).toBe("Short");
  });

  it("prevents duplicate submit while pending", () => {
    render(<ReviewForm productId="prod_1" copy={copy} locale="en-US" status="pending" />);
    const button = screen.getByRole("button", { name: "Submitting…" });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("aria-disabled")).toBe("true");
  });

  it.each(longLabels)("renders long %s copy without crashing", (locale) => {
    render(
      <ReviewForm
        productId="prod_1"
        policy={{ href: "/reviews-policy" }}
        copy={reviewFormCopy(catalogs[locale])}
        locale={locale}
      />,
    );
    expect(
      screen.getByRole("button", { name: catalogs[locale].organisms.reviewForm.submit }),
    ).toBeTruthy();
  });
});
