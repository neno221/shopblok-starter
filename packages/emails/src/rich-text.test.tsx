import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fillRichText, lexicalToText, paragraphs, RichText, richTextHasText } from ".";

const text = (value: string, format = 0) => ({ type: "text", text: value, format });
const doc = (...children: object[]) => ({ root: { type: "root", children } });

const sample = doc(
  { type: "heading", tag: "h2", children: [text("Title")] },
  {
    type: "paragraph",
    children: [
      text("Bold", 1),
      text(" and "),
      text("italic", 2),
      { type: "linebreak" },
      text("next"),
    ],
  },
  {
    type: "list",
    listType: "number",
    children: [
      { type: "listitem", children: [text("one")] },
      {
        type: "listitem",
        children: [
          {
            type: "list",
            listType: "bullet",
            children: [{ type: "listitem", children: [text("nested")] }],
          },
        ],
      },
      { type: "listitem", children: [text("two")] },
    ],
  },
  { type: "quote", children: [text("A quote")] },
  { type: "paragraph", children: [] },
);

describe("the rich text (D121)", () => {
  it("draws headings, paragraphs with marks and breaks, lists and quotes, and leaves empty blocks out", () => {
    const html = renderToStaticMarkup(<RichText document={sample} />);
    expect(html).toMatch(/<h2[^>]*>Title<\/h2>/);
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<br/>");
    expect(html).toMatch(/<ol[^>]*><li[^>]*>one<\/li><li[^>]*><ul/);
    expect(html).toMatch(/<blockquote[^>]*>/);
    expect(html.match(/<p /g)?.length).toBe(1);
    expect(html).not.toMatch(/padding-inline-start|border-inline-start/i);
    expect(html).toContain("padding-left:24px");
    expect(html).toContain("border-left:4px solid");

    const rtlHtml = renderToStaticMarkup(<RichText document={sample} dir="rtl" />);
    expect(rtlHtml).not.toMatch(/padding-inline-start|border-inline-start/i);
    expect(rtlHtml).toContain("padding-right:24px");
    expect(rtlHtml).toContain("padding-right:16px");
    expect(rtlHtml).toContain("border-right:4px solid");
  });

  it("reads as plain text the way T70's lexicalToText did", () => {
    expect(lexicalToText(sample)).toBe(
      "Title\n\nBold and italic\nnext\n\n1. one\n  - nested\n2. two\n\nA quote",
    );
    expect(lexicalToText(null)).toBe("");
    expect(lexicalToText({ root: "x" })).toBe("");
  });

  it("fills the variables in text nodes only, and not a link's URL", () => {
    const filled = fillRichText(
      doc({
        type: "paragraph",
        children: [
          text("Hi {{email}}"),
          {
            type: "link",
            fields: { url: "https://x.example/{{email}}" },
            children: [text("{{code}}")],
          },
        ],
      }),
      ["email"],
      { email: "a@b.c", code: "1" },
    );
    expect(lexicalToText(filled)).toBe("Hi a@b.c{{code}} (https://x.example/%7B%7Bemail%7D%7D)");
  });

  it("knows a document with text from one without", () => {
    expect(richTextHasText(paragraphs(["x"]))).toBe(true);
    expect(richTextHasText(paragraphs([" "]))).toBe(false);
    expect(richTextHasText({ root: { children: [] } })).toBe(false);
    expect(richTextHasText("x")).toBe(false);
  });

  it("drops unsafe link schemes in plain text and tolerates malformed documents in fillRichText", () => {
    const doc = {
      root: {
        type: "root",
        children: [
          {
            type: "paragraph",
            children: [
              { type: "link", fields: { url: "data:text/html,hi" }, children: [text("bad")] },
              text(" "),
              {
                type: "autolink",
                fields: { url: "mailto:hi@example.com" },
                children: [text("mail")],
              },
            ],
          },
        ],
      },
    };
    expect(lexicalToText(doc)).toBe("bad mail (mailto:hi@example.com)");
    expect(fillRichText(null as unknown as never, ["email"], { email: "a@b.c" })).toEqual({
      root: { type: "root", children: [] },
    });

    const arrayRoot = { root: [text("bad")] } as unknown as never;
    expect(richTextHasText(arrayRoot)).toBe(false);
    expect(lexicalToText(arrayRoot)).toBe("");
    expect(fillRichText(arrayRoot, ["email"], { email: "a@b.c" })).toEqual({
      root: { type: "root", children: [] },
    });
    expect(renderToStaticMarkup(<RichText document={arrayRoot} />)).toBe("");

    const dirtyChildren = {
      root: {
        type: "root",
        children: [
          null,
          "bad",
          42,
          [],
          { type: "paragraph", children: [null, 1, [], text("Hi {{email}}")] },
        ],
      },
    } as unknown as never;
    expect(richTextHasText(dirtyChildren)).toBe(true);
    const filledDirty = fillRichText(dirtyChildren, ["email"], { email: "a@b.c" });
    expect(lexicalToText(filledDirty)).toBe("Hi a@b.c");
    expect(renderToStaticMarkup(<RichText document={filledDirty} />)).toContain("Hi a@b.c");
  });
});
