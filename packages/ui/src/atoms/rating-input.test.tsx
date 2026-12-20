import { catalogs } from "@shopblok/i18n";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { longLabels } from "../test-support/long-labels";
import { RatingInput } from "./rating-input";

const copy = catalogs.en.atoms.ratingInput;

describe("RatingInput", () => {
  it("renders a fieldset with a legend and five 1..5 native radios", () => {
    const { container } = render(
      <RatingInput legend="Overall rating" copy={copy} locale="en-US" required />,
    );
    const fieldset = screen.getByRole("radiogroup", { name: "Overall rating" });
    expect(fieldset.getAttribute("data-slot")).toBe("rating-input");
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(5);
    expect(radios.map((radio) => radio.value)).toEqual(["1", "2", "3", "4", "5"]);
    expect(radios.map((radio) => radio.getAttribute("name"))).toEqual([
      "rating",
      "rating",
      "rating",
      "rating",
      "rating",
    ]);
    expect(radios.every((radio) => radio.required)).toBe(true);
    expect(screen.getByRole("radio", { name: "1 star" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "5 stars" })).toBeTruthy();
    const labels = container.querySelectorAll("[data-slot=rating-input-star]");
    expect(labels).toHaveLength(5);
    for (const label of labels) {
      expect(label.className).toContain("min-h-11");
      expect(label.className).toContain("min-w-11");
    }
  });

  it("checks the initial rating and allows selection by click and keyboard", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <RatingInput defaultValue={4} copy={copy} locale="en-US" onValueChange={onValueChange} />,
    );
    const four = screen.getByRole("radio", { name: "4 stars" }) as HTMLInputElement;
    const five = screen.getByRole("radio", { name: "5 stars" }) as HTMLInputElement;
    expect(four.checked).toBe(true);
    expect(five.checked).toBe(false);

    await user.click(five);
    expect(five.checked).toBe(true);
    expect(four.checked).toBe(false);
    expect(onValueChange).toHaveBeenCalledWith(5);

    four.focus();
    await user.keyboard("{ArrowRight}");
    expect(five.checked).toBe(true);
  });

  it("associates error and hint with aria-invalid and aria-describedby", () => {
    render(
      <RatingInput
        copy={copy}
        locale="en-US"
        error="Choose a rating from 1 to 5 stars."
        hint="Required"
      />,
    );
    const fieldset = screen.getByRole("radiogroup", { name: "Rating" });
    expect(fieldset.getAttribute("aria-invalid")).toBe("true");
    const described = fieldset.getAttribute("aria-describedby") ?? "";
    const error = screen.getByText("Choose a rating from 1 to 5 stars.");
    const hint = screen.getByText("Required");
    const errorParagraph = error.closest("p");
    expect(described.split(" ")).toEqual([errorParagraph?.id, hint.id]);
    expect(errorParagraph?.closest("[aria-live]")?.getAttribute("aria-live")).toBe("polite");
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.getAttribute("aria-invalid")).toBe("true");
      expect(radio.getAttribute("aria-describedby")).toBe(described);
    }
  });

  it("disables all radios when disabled", () => {
    render(<RatingInput copy={copy} locale="en-US" disabled defaultValue={3} />);
    const fieldset = screen.getByRole("radiogroup") as HTMLFieldSetElement;
    expect(fieldset.disabled).toBe(true);
    for (const radio of screen.getAllByRole("radio") as HTMLInputElement[]) {
      expect(radio.disabled).toBe(true);
    }
  });

  it.each(longLabels)("renders long %s labels without breaking", (locale, strings) => {
    const localized = catalogs[locale].atoms.ratingInput;
    render(
      <RatingInput
        legend={strings.helpText}
        copy={localized}
        locale={locale}
        error={strings.hint}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: strings.helpText })).toBeTruthy();
    expect(screen.getByText(strings.hint)).toBeTruthy();
  });
});
