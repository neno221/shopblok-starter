// @vitest-environment happy-dom
import { pageFixtures } from "@shopblok/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getRecentlyViewed,
  isStoredCard,
  MAX_RECENTLY_VIEWED,
  rememberViewed,
  resetRecentlyViewed,
} from "./recently-viewed";

const [fixtureCard] = pageFixtures.en.productDetail.related?.products ?? [];
if (fixtureCard === undefined) throw new Error("the fixtures have no related cards");
const card = {
  ...fixtureCard,
  images: fixtureCard.images.map((image, index) => ({
    ...image,
    src: `/media/product-${index}.jpg`,
  })),
};
const KEY = "shopblok:recently-viewed";

beforeEach(() => {
  window.localStorage.clear();
  resetRecentlyViewed();
});

describe("recently viewed (D61)", () => {
  it("keeps the newest first, once, per market, nine at most", () => {
    for (let index = 0; index < 12; index += 1)
      rememberViewed("en-us", { ...card, id: `prod_${index}` });
    rememberViewed("en-us", { ...card, id: "prod_3" });
    const list = getRecentlyViewed("en-us");
    expect(list).toHaveLength(MAX_RECENTLY_VIEWED);
    expect(list[0]?.id).toBe("prod_3");
    expect(list.filter((each) => each.id === "prod_3")).toHaveLength(1);
    expect(getRecentlyViewed("el-cy")).toEqual([]);
  });

  it("gives the same array until the list changes", () => {
    rememberViewed("en-us", card);
    expect(getRecentlyViewed("en-us")).toBe(getRecentlyViewed("en-us"));
  });

  it("drops a stored card whose link or picture is not this site's", () => {
    expect(isStoredCard(card)).toBe(true);
    expect(isStoredCard({ ...card, href: "javascript:alert(1)" })).toBe(false);
    expect(isStoredCard({ ...card, href: "//evil.example/x" })).toBe(false);
    for (const badHref of [
      "/\\evil.example",
      "/%2f/evil",
      "/%5cevil",
      "/us/products/x\n",
      "/us/products/x y",
      "/us/products/x\u0000",
    ]) {
      expect(isStoredCard({ ...card, href: badHref }), badHref).toBe(false);
    }
    for (const badSrc of [
      "javascript:x",
      "data:image/svg+xml,<svg onload=alert(1)/>",
      "/\\evil.example/a.png",
      "/%2f/evil.png",
      "http://evil.example/a.png",
      "https://evil.example/a.png bad",
      "https://evil.example/a.png\r\n",
      "data:image/png;base64,bad!@#",
      "https://",
    ]) {
      expect(
        isStoredCard({
          ...card,
          images: [{ ...card.images[0]!, src: badSrc }],
        }),
        badSrc,
      ).toBe(false);
    }
    expect(
      isStoredCard({
        ...card,
        images: [{ ...card.images[0]!, src: "https://cdn.example.com/media/p.jpg" }],
      }),
    ).toBe(true);
    expect(
      isStoredCard({
        ...card,
        images: [
          {
            ...card.images[0]!,
            src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4/vQJAAVnArFjlSldAAAAAElFTkSuQmCC",
          },
        ],
      }),
    ).toBe(true);
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        "en-us": [card, { ...card, id: "bad", href: "javascript:x" }, 42],
      }),
    );
    resetRecentlyViewed();
    expect(getRecentlyViewed("en-us").map((each) => each.id)).toEqual([card.id]);
  });

  it("keeps an own-domain market's https link, and no other absolute one (H17)", () => {
    const own = { ...card, href: "https://shop.example/products/tee" };
    rememberViewed("de-de", own);
    resetRecentlyViewed();
    expect(getRecentlyViewed("de-de")).toEqual([own]);
    for (const href of [
      "http://shop.example/products/tee",
      "javascript:alert(1)",
      "//shop.example/products/tee",
      "data:text/html,x",
      "data:image/png;base64,iVBORw0KGgo=",
      "https://",
    ])
      expect(isStoredCard({ ...card, href }), href).toBe(false);
  });

  it("reads broken storage as nothing", () => {
    window.localStorage.setItem(KEY, "{not json");
    resetRecentlyViewed();
    expect(getRecentlyViewed("en-us")).toEqual([]);
  });
});
