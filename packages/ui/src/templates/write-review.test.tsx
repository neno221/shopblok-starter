import { catalogs } from "@shopblok/i18n";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WriteReviewTemplate, writeReviewCopy } from "./write-review";

const copy = writeReviewCopy(catalogs.en);
const product = {
  id: "prod_1",
  title: "Heritage Hoodie",
  handle: "heritage-hoodie",
  href: "/us/products/heritage-hoodie",
};

describe("WriteReviewTemplate", () => {
  it("renders signed-out state with login link back to the review page", () => {
    render(
      <WriteReviewTemplate
        product={product}
        screen={{
          kind: "signed-out",
          loginHref: "/us/login?next=%2Fus%2Fproducts%2Fheritage-hoodie%2Freview",
        }}
        copy={copy}
        locale="en-US"
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Write a review" })).toBeTruthy();
    const login = screen.getByRole("link", { name: "Sign in" });
    expect(login.getAttribute("href")).toBe(
      "/us/login?next=%2Fus%2Fproducts%2Fheritage-hoodie%2Freview",
    );
  });

  it("renders own-review state with moderation status badge and delete form (no edit)", () => {
    const { container } = render(
      <WriteReviewTemplate
        product={product}
        screen={{
          kind: "own-review",
          review: {
            id: "rev_1",
            author: "Maria K.",
            rating: 5,
            title: "Warm fleece",
            body: "Held up nicely through several washes already.",
            createdAt: "2026-12-01T10:00:00.000Z",
            verified: true,
            language: "en",
            status: "pending",
          },
        }}
        copy={copy}
        locale="en-US"
        deleteAction="/us/products/heritage-hoodie/review"
      />,
    );
    expect(screen.getByText("Pending review")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete my review" })).toBeTruthy();
    expect(container.querySelector('input[name="status"]')).toBeNull();
    expect(container.querySelector('[data-slot="review-form"]')).toBeNull();
  });

  it("formats too-many {minutes} ICU placeholder on own-review error alert", () => {
    render(
      <WriteReviewTemplate
        product={product}
        screen={{
          kind: "own-review",
          review: {
            id: "rev_1",
            author: "Maria K.",
            rating: 5,
            title: "Warm fleece",
            body: "Held up nicely through several washes already.",
            createdAt: "2026-12-01T10:00:00.000Z",
            verified: true,
            language: "en",
            status: "approved",
          },
        }}
        errors={{ form: "too-many", retryAfter: 125 }}
        copy={copy}
        locale="en-US"
        deleteAction="/us/products/heritage-hoodie/review"
      />,
    );
    const alertText = screen.getByRole("alert").textContent ?? "";
    expect(alertText).toContain("3 minutes");
    expect(alertText).not.toContain("{minutes");
  });

  it("renders not-bought state with orders and guest order lookup links", () => {
    render(
      <WriteReviewTemplate
        product={product}
        screen={{
          kind: "not-bought",
          ordersHref: "/us/account/orders",
          lookupHref: "/us/order/lookup",
        }}
        copy={copy}
        locale="en-US"
      />,
    );
    expect(screen.getByText("Only customers who bought this product can review it.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "View your orders" }).getAttribute("href")).toBe(
      "/us/account/orders",
    );
    expect(
      screen.getByRole("link", { name: "Add the order to your account" }).getAttribute("href"),
    ).toBe("/us/order/lookup");
  });

  it("renders form and thanks states", () => {
    const { rerender } = render(
      <WriteReviewTemplate
        product={product}
        screen={{ kind: "form", policy: { href: "/us/how-we-check-reviews" } }}
        copy={copy}
        locale="en-US"
      />,
    );
    expect(screen.getByRole("button", { name: "Submit review" })).toBeTruthy();

    rerender(
      <WriteReviewTemplate
        product={product}
        screen={{ kind: "thanks" }}
        copy={copy}
        locale="en-US"
      />,
    );
    expect(
      screen.getByText("Thanks. Your review will appear once our team has checked it."),
    ).toBeTruthy();
  });
});
