import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { HeartIcon } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { longLabels } from "../test-support/long-labels";
import { IconButton } from "./icon-button";

describe("IconButton", () => {
  it("is a button named by its label, 32 px visually with a 44 × 44 ::after hit area", () => {
    render(
      <IconButton label="Save for later">
        <HeartIcon />
      </IconButton>,
    );
    const button = screen.getByRole("button", { name: "Save for later" });
    expect(button.className).toContain("size-8");
    expect(button.className).toContain("after:-inset-[7px]");
    expect(button.getAttribute("data-slot")).toBe("icon-button");
    // The icon is decoration: the name is the label alone.
    expect(button.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("maps xs, sm, default, and lg to Button icon sizes with 44 px ::after hit areas", () => {
    render(
      <>
        <IconButton label="XS" size="xs">
          <HeartIcon />
        </IconButton>
        <IconButton label="SM" size="sm">
          <HeartIcon />
        </IconButton>
        <IconButton label="LG" size="lg">
          <HeartIcon />
        </IconButton>
      </>,
    );
    expect(screen.getByRole("button", { name: "XS" }).className).toContain("size-6");
    expect(screen.getByRole("button", { name: "XS" }).className).toContain("after:-inset-[11px]");
    expect(screen.getByRole("button", { name: "SM" }).className).toContain("size-7");
    expect(screen.getByRole("button", { name: "SM" }).className).toContain("after:-inset-[9px]");
    expect(screen.getByRole("button", { name: "LG" }).className).toContain("size-9");
    expect(screen.getByRole("button", { name: "LG" }).className).toContain("after:-inset-[5px]");
  });

  it("requires a label, and the label is the name", () => {
    // @ts-expect-error -- `label` is required: an icon-only button has no other name (D30).
    render(<IconButton>x</IconButton>);
    render(
      <IconButton label="Save" {...{ "aria-label": "Other" }}>
        <HeartIcon />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("is reached with Tab, draws the Nova focus ring and fires on Enter and Space", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <IconButton label="Save" onClick={onClick}>
        <HeartIcon />
      </IconButton>,
    );
    await user.tab();
    const button = screen.getByRole("button", { name: "Save" });
    expect(document.activeElement).toBe(button);
    expect(button.className).toContain("focus-visible:ring-ring/50");
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("does nothing when disabled", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <IconButton label="Save" disabled onClick={onClick}>
        <HeartIcon />
      </IconButton>,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it.each(longLabels)("takes a long %s label as its name", (_locale, strings) => {
    render(
      <IconButton label={strings.hint}>
        <HeartIcon />
      </IconButton>,
    );
    expect(screen.getByRole("button", { name: strings.hint })).toBeTruthy();
  });
});
