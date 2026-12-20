import { sampleImage } from "@shopblok/fixtures";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { longLabels } from "../test-support/long-labels";
import { Image } from "./image";

const frameOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-slot=image]") as HTMLElement;

describe("Image", () => {
  it("renders the picture named by its alt, in a frame with an aspect ratio and a radius token", () => {
    const { container } = render(
      <Image
        src={sampleImage.src}
        sizes="320px"
        alt="A folded hoodie"
        ratio="portrait"
        radius="lg"
      />,
    );
    expect(screen.getByRole("img", { name: "A folded hoodie" })).toBeTruthy();
    const frame = frameOf(container);
    expect(frame.className).toContain("aspect-[4/5]");
    expect(frame.className).toContain("rounded-lg");
    expect(frame.className).toContain("overflow-hidden");
  });

  it("is a square with the md radius by default", () => {
    const { container } = render(<Image src={sampleImage.src} sizes="320px" alt="x" />);
    expect(frameOf(container).className).toContain("aspect-square");
    expect(frameOf(container).className).toContain("rounded-md");
  });

  it("shows a skeleton until the picture has loaded, then hides it", async () => {
    const { container } = render(
      <Image src={sampleImage.src} sizes="320px" alt="A folded hoodie" />,
    );
    const frame = frameOf(container);
    expect(frame.querySelector("[data-slot=image-placeholder]")).not.toBeNull();
    expect(frame.getAttribute("data-loaded")).toBeNull();
    fireEvent.load(screen.getByRole("img", { name: "A folded hoodie" }));
    // next/image reports the load after the picture has decoded.
    await waitFor(() => expect(frame.querySelector("[data-slot=image-placeholder]")).toBeNull());
    expect(frame.getAttribute("data-loaded")).toBe("");
  });

  it("draws the picture while it loads, over the skeleton, and hides only a failed one (T113)", async () => {
    // Hidden until `onLoad`, a page's largest picture waited for the page's scripts (LCP), and
    // stayed hidden without them.
    render(<Image src={sampleImage.src} sizes="320px" alt="A folded hoodie" />);
    const picture = screen.getByRole("img", { name: "A folded hoodie" });
    expect(picture.className).not.toMatch(/opacity-0|invisible|hidden/);
    fireEvent.error(picture);
    await waitFor(() => expect(picture.className).toContain("opacity-0"));
  });

  it("drops the skeleton and marks the frame when the picture fails to load", async () => {
    // A data URI that does not decode, so nothing loads after the error.
    const { container } = render(
      <Image src="data:image/png;base64,AAAA" sizes="320px" alt="A folded hoodie" />,
    );
    const frame = frameOf(container);
    fireEvent.error(screen.getByRole("img", { name: "A folded hoodie" }));
    await waitFor(() => expect(frame.getAttribute("data-failed")).toBe(""));
    expect(frame.querySelector("[data-slot=image-placeholder]")).toBeNull();
    expect(frame.querySelector("[data-slot=image-failed]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(screen.getByRole("img", { name: "A folded hoodie" })).toBeTruthy();
  });

  it("shows the skeleton again for a new src", async () => {
    const other = `${sampleImage.src}#other`;
    const { container, rerender } = render(<Image src={sampleImage.src} sizes="320px" alt="x" />);
    const frame = frameOf(container);
    fireEvent.load(screen.getByRole("img"));
    await waitFor(() => expect(frame.getAttribute("data-loaded")).toBe(""));
    rerender(<Image src={other} sizes="320px" alt="x" />);
    expect(frame.getAttribute("data-loaded")).toBeNull();
    expect(frame.querySelector("[data-slot=image-placeholder]")).not.toBeNull();
  });

  it("hides the skeleton from assistive technology", () => {
    const { container } = render(<Image src={sampleImage.src} sizes="320px" alt="x" />);
    expect(
      container.querySelector("[data-slot=image-placeholder]")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("takes an empty alt, but only when it is passed on purpose", () => {
    const { container } = render(<Image src={sampleImage.src} sizes="320px" alt="" />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  it("requires alt", () => {
    /* eslint-disable jsx-a11y/alt-text -- deliberately omitting alt to verify TypeScript rejects it */
    // @ts-expect-error -- `alt` is required: an image needs a description, or an empty one on purpose.
    render(<Image src={sampleImage.src} sizes="320px" />);
    /* eslint-enable jsx-a11y/alt-text */
  });

  it("requires sizes, so a card cannot fetch a full-width source by leaving it out", () => {
    // @ts-expect-error -- `sizes` is required (PR 43 review, item 13).
    render(<Image src={sampleImage.src} alt="x" />);
  });

  it("passes sizes on to the picture, with the sources it picks from", () => {
    // A path, not the data URI: next/image writes no srcset or sizes for a data URI.
    render(<Image src="/hoodie.jpg" alt="x" sizes="(min-width: 768px) 25vw, 50vw" />);
    expect(screen.getByRole("img").getAttribute("srcset")).toContain("w=640");
    expect(screen.getByRole("img").getAttribute("sizes")).toBe("(min-width: 768px) 25vw, 50vw");
  });

  it.each(longLabels)("takes a long %s alt", (_locale, strings) => {
    render(<Image src={sampleImage.src} sizes="320px" alt={strings.imageAlt} />);
    expect(screen.getByRole("img", { name: strings.imageAlt })).toBeTruthy();
  });
});
