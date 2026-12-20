import { catalogs } from "@shopblok/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { findMarket } from "../../lib/markets/market";
import { seeded } from "../../lib/markets/test-maps";
import type { LayoutBlock } from "../../lib/cms/resolve/sections";
import { fakeCatalog, synced, unitedStates } from "../../test-support/fake-catalog";
import type { CommerceContext } from "../../lib/cms/resolve/commerce";
import { RenderBlocks } from "./render-blocks";

const us = findMarket(seeded, "en-us")!;

const paragraph = (children: unknown[]) => ({
  type: "paragraph",
  version: 1,
  direction: null,
  format: "",
  indent: 0,
  textFormat: 0,
  children,
});
const textNode = (text: string) => ({
  type: "text",
  version: 1,
  text,
  format: 0,
  style: "",
  mode: "normal",
  detail: 0,
});
const linkNode = (fields: Record<string, unknown>, text: string) => ({
  type: "link",
  version: 3,
  direction: null,
  format: "",
  indent: 0,
  fields,
  children: [textNode(text)],
});
const state = (children: unknown[]) => ({
  root: { type: "root", version: 1, direction: null, format: "", indent: 0, children },
});

const faq = (id: string, question: string, variant = "standard") =>
  ({
    blockType: "faq",
    id,
    variant,
    heading: "Questions",
    items: [{ id: `${id}-q`, question, answer: "An answer." }],
  }) as unknown as LayoutBlock;

// An async server component: awaited, then rendered as the server would.
const render = async (blocks: LayoutBlock[]) =>
  renderToStaticMarkup(
    await RenderBlocks({ blocks, context: { market: us, map: seeded }, messages: catalogs.en }),
  );

describe("RenderBlocks (T63)", () => {
  it("draws each block by its section, in order, with its settings", async () => {
    const html = await render([
      {
        blockType: "spacer",
        id: "s",
        variant: "standard",
        size: "small",
        divider: true,
        sectionSettings: { anchor: "gap", surface: "muted" },
      },
      faq("f", "Shipping?"),
    ] as unknown as LayoutBlock[]);
    expect(html.indexOf('data-slot="spacer-section"')).toBeLessThan(
      html.indexOf('data-slot="faq-section"'),
    );
    expect(html).toContain('id="gap"');
    expect(html).toContain('data-surface="muted"');
  });

  it("draws each block's variant, and the first for a value it does not have, logged once (D99)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const spacer = (id: string, variant: string) => ({
      blockType: "spacer",
      id,
      variant,
      size: "small",
      divider: false,
    });
    const html = await render([
      spacer("a", "standard"),
      spacer("b", "from-a-later-version"),
      spacer("c", "from-a-later-version"),
    ] as unknown as LayoutBlock[]);
    expect(html.match(/data-slot="spacer-section"/g)).toHaveLength(3);
    expect(html.match(/data-variant="standard"/g)).toHaveLength(3);
    expect(warn.mock.calls).toEqual([
      [
        'spacer: no variant "from-a-later-version" (a value from another version?); drawing "standard".',
      ],
    ]);
    warn.mockRestore();
  });

  it("renders rich text with the market's link rule: internal to the market, unsafe as text", async () => {
    const html = await render([
      {
        blockType: "richText",
        id: "r",
        variant: "standard",
        content: state([
          paragraph([
            textNode("See "),
            linkNode(
              {
                linkType: "internal",
                doc: { relationTo: "products", value: { id: 1, handle: "heritage-hoodie" } },
              },
              "the hoodie",
            ),
            textNode(", "),
            linkNode({ linkType: "custom", url: "/sale", newTab: true }, "the sale"),
            textNode(" and "),
            linkNode({ linkType: "custom", url: "javascript:alert(1)" }, "nothing"),
          ]),
        ]),
      },
    ] as unknown as LayoutBlock[]);
    expect(html).toContain('<a href="/us/products/heritage-hoodie">the hoodie</a>');
    expect(html).toContain(
      '<a href="/us/sale" target="_blank" rel="noopener noreferrer">the sale<span data-slot="visually-hidden" class="sr-only"> (Opens in a new tab)</span></a>',
    );
    expect(html).not.toContain("javascript:");
    expect(html).toContain("nothing");
    expect(html).toContain('data-slot="prose"');
  });

  it("writes one FAQPage JSON-LD for all the page's questions, and none without a FAQ", async () => {
    const html = await render([faq("a", "Shipping?"), faq("b", "Returns?")]);
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0]?.[1] ?? "{}") as {
      "@type": string;
      mainEntity: { name: string }[];
    };
    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity.map((question) => question.name)).toEqual(["Shipping?", "Returns?"]);
    expect(await render([])).not.toContain("application/ld+json");
  });

  it("keeps one FAQPage JSON-LD with a side-heading FAQ among them (T82)", async () => {
    const html = await render([faq("a", "Shipping?", "side-heading"), faq("b", "Returns?")]);
    expect(html).toContain('data-variant="side-heading"');
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0]?.[1] ?? "{}") as { mainEntity: { name: string }[] };
    expect(data.mainEntity.map((question) => question.name)).toEqual(["Shipping?", "Returns?"]);
  });

  it("escapes the editor's text in the JSON-LD", async () => {
    const html = await render([faq("x", "</script><script>alert(1)</script>")]);
    expect(html).not.toContain("</script><script>alert(1)");
  });

  it("draws an embed's poster and play button, and no frame", async () => {
    const html = await render([
      {
        blockType: "video",
        id: "v",
        variant: "standard",
        title: "How it is made",
        source: "embed",
        url: "https://vimeo.com/76979871",
      },
    ] as unknown as LayoutBlock[]);
    expect(html).toContain("Play video: How it is made");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("vimeo.com/");
  });
});

describe("RenderBlocks, the commerce blocks (T64)", () => {
  const commerce: CommerceContext = {
    market: "us",
    reads: fakeCatalog(unitedStates).reads,
    hrefs: {
      product: (handle) => `/us/products/${handle}`,
      category: (path) => `/us/categories/${path}`,
      collection: (handle) => `/us/collections/${handle}`,
    },
    now: "2026-10-29T12:00:00.000Z",
    storeHref: "/us/store",
    words: {
      empty: { title: "Nothing", text: "None yet.", action: "Shop" },
      recentlyViewed: "Recently viewed",
    },
  };
  const blocks = [
    {
      blockType: "hero",
      id: "h",
      variant: "standard",
      heading: "Autumn is here",
      productSource: { mode: "handpicked", products: [synced("prod_mug")] },
    },
    {
      blockType: "productCollection",
      id: "p",
      variant: "standard",
      heading: "New in",
      display: "grid",
      productSource: { mode: "newest", limit: 2 },
    },
    { blockType: "recentlyViewed", id: "r", variant: "standard" },
  ] as unknown as LayoutBlock[];
  const draw = async (heroTitle: boolean, withCatalog = true) =>
    renderToStaticMarkup(
      await RenderBlocks({
        blocks,
        context: { market: us, map: seeded, ...(withCatalog ? { commerce } : {}) },
        messages: catalogs.en,
        heroTitle,
      }),
    );

  it("draws them with the market's catalog, prices in its currency", async () => {
    const html = await draw(false);
    expect(html).toContain('data-slot="hero-section"');
    expect(html).toMatch(/<h2[^>]*data-slot="hero-heading"[^>]*>Autumn is here<\/h2>/);
    expect(html).toContain('data-slot="product-collection-section"');
    expect(html).toContain("/us/products/hoodie");
    expect(html).toContain("$65.00");
    // The visitor's list is the browser's: nothing on the server (D44).
    expect(html).not.toContain("Recently viewed");
  });

  it("gives the page's h1 to a hero that opens it, and leaves the blocks out without a catalog", async () => {
    expect(await draw(true)).toMatch(/<h1[^>]*data-slot="hero-heading"/);
    expect(await draw(false, false)).toBe("");
  });
});

describe("RenderBlocks: the forms (T67, D81)", async () => {
  const contact = {
    id: 4,
    title: "Contact",
    confirmationMessage: state([paragraph([textNode("Thanks, we write back.")])]),
    fields: [
      { blockType: "text", id: "f1", name: "name", label: "Name", required: true },
      { blockType: "message", id: "f2", message: state([paragraph([textNode("We read all.")])]) },
      { blockType: "email", id: "f3", name: "email", label: "Email", required: true },
    ],
  };
  const signup = {
    id: 3,
    title: "Newsletter",
    fields: [{ blockType: "email", id: "e1", name: "address", label: "Email", required: true }],
  };

  it("draws a form block with the editor's text between the fields and the spam trap, posting to its anchor", async () => {
    const html = await render([
      { blockType: "formBlock", id: "c1", variant: "standard", heading: "Write", form: contact },
    ] as unknown as LayoutBlock[]);
    expect(html).toContain('id="form-c1"');
    expect(html).toContain('name="name"');
    expect(html).toContain('name="email"');
    expect(html).toContain("We read all.");
    expect(html).toMatch(/<div hidden="" data-slot="form-honeypot">.*name="website"/);
    // The confirmation is drawn only once the form is sent.
    expect(html).not.toContain("Thanks, we write back.");
  });

  it("draws a newsletter with its form's own field name and the spam trap", async () => {
    const html = await render([
      {
        blockType: "newsletter",
        id: "n1",
        variant: "standard",
        form: signup,
        privacy: { type: "custom", url: "/privacy" },
      },
    ] as unknown as LayoutBlock[]);
    expect(html).toContain('id="form-n1"');
    expect(html).toContain('name="address"');
    expect(html).toContain('href="/us/privacy"');
    expect(html).toContain('name="website"');
  });
});
