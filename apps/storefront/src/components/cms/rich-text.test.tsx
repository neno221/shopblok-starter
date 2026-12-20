import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findMarket } from "../../lib/markets/market";
import { seeded } from "../../lib/markets/test-maps";
import type { LexicalState } from "../../lib/cms/resolve/sections";
import { CmsRichText } from "./rich-text";

const us = findMarket(seeded, "en-us")!;
const cy = findMarket(seeded, "el-cy")!;

const textNode = (text: string) => ({
  type: "text",
  version: 1,
  text,
  format: 0,
  style: "",
  mode: "normal",
  detail: 0,
});

const paragraph = (children: unknown[]) => ({
  type: "paragraph",
  version: 1,
  direction: null,
  format: "",
  indent: 0,
  textFormat: 0,
  children,
});

const headingNode = (tag: string, text: string) => ({
  type: "heading",
  version: 1,
  tag,
  direction: null,
  format: "",
  indent: 0,
  children: [textNode(text)],
});

const linkNode = (type: "link" | "autolink", fields: Record<string, unknown>, text: string) => ({
  type,
  version: 3,
  direction: null,
  format: "",
  indent: 0,
  fields,
  children: [textNode(text)],
});

const doc = (children: unknown[]) =>
  ({
    root: { type: "root", version: 1, direction: null, format: "", indent: 0, children },
  }) as unknown as LexicalState;

describe("CmsRichText (S14)", () => {
  it("appends a localized visually-hidden new-tab note to target=_blank links and autolinks", () => {
    const data = doc([
      paragraph([
        linkNode("link", { linkType: "custom", url: "/sale", newTab: true }, "Sale"),
        textNode(" "),
        linkNode("autolink", { url: "https://example.com", newTab: true }, "https://example.com"),
        textNode(" "),
        linkNode("link", { linkType: "custom", url: "/about", newTab: false }, "About"),
      ]),
    ]);

    const enHtml = renderToStaticMarkup(
      <CmsRichText data={data} context={{ market: us, map: seeded }} />,
    );
    expect(enHtml).toContain(
      '<a href="/us/sale" target="_blank" rel="noopener noreferrer">Sale<span data-slot="visually-hidden" class="sr-only"> (Opens in a new tab)</span></a>',
    );
    expect(enHtml).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">https://example.com<span data-slot="visually-hidden" class="sr-only"> (Opens in a new tab)</span></a>',
    );
    expect(enHtml).toContain('<a href="/us/about">About</a>');

    const elHtml = renderToStaticMarkup(
      <CmsRichText
        data={data}
        context={{ market: cy, map: seeded, newTabLabel: "Ανοίγει σε νέα καρτέλα" }}
      />,
    );
    expect(elHtml).toContain("(Ανοίγει σε νέα καρτέλα)");

    const customHtml = renderToStaticMarkup(
      <CmsRichText
        data={data}
        context={{ market: us, map: seeded, newTabLabel: "External window" }}
      />,
    );
    expect(customHtml).toContain("(External window)");
  });

  it("clamps h1 headings to h2 by default and respects minHeadingLevel=3", () => {
    const data = doc([
      headingNode("h1", "Top"),
      headingNode("h2", "Sub"),
      headingNode("h3", "Detail"),
      headingNode("h4", "Minor"),
    ]);

    const defaultHtml = renderToStaticMarkup(
      <CmsRichText data={data} context={{ market: us, map: seeded }} />,
    );
    expect(defaultHtml).not.toContain("<h1");
    expect(defaultHtml).toContain("<h2>Top</h2>");
    expect(defaultHtml).toContain("<h2>Sub</h2>");
    expect(defaultHtml).toContain("<h3>Detail</h3>");
    expect(defaultHtml).toContain("<h4>Minor</h4>");

    const minThreeHtml = renderToStaticMarkup(
      <CmsRichText data={data} context={{ market: us, map: seeded }} minHeadingLevel={3} />,
    );
    expect(minThreeHtml).not.toContain("<h1");
    expect(minThreeHtml).not.toContain("<h2");
    expect(minThreeHtml).toContain("<h3>Top</h3>");
    expect(minThreeHtml).toContain("<h3>Sub</h3>");
    expect(minThreeHtml).toContain("<h3>Detail</h3>");
    expect(minThreeHtml).toContain("<h4>Minor</h4>");
  });
});
