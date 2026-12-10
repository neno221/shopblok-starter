import { beforeEach, describe, expect, it, vi } from "vitest";

// D81 (T67): the forms the server action takes posts to, read from the footer and the published
// pages. The cache is a stand-in that holds what `cached` says (`null`: no content database, or
// `undefined`: run the loader), and the Local API is a fake.

const find = vi.fn();
const findGlobal = vi.fn();
let cached: number[] | null | undefined;
vi.mock("./payload", () => ({ getPayloadClient: async () => ({ find, findGlobal }) }));
vi.mock("./read", () => ({
  CMS_FALLBACK_LOCALE: "en",
  cmsRead:
    (load: (...args: unknown[]) => unknown) =>
    async (_reader: unknown, ...args: unknown[]) =>
      cached !== undefined
        ? cached
        : load({ find, findGlobal }, { locale: "en", draft: false, user: null }, ...args),
}));

const { isFormPlaced, PLACED_FORMS_REFRESH_COOLDOWN_MS, resetPlacedFormsRefresh } =
  await import("./forms");
const reader = { market: { language: "en" }, draft: false };

beforeEach(() => {
  cached = undefined;
  resetPlacedFormsRefresh();
  find.mockReset();
  findGlobal.mockReset();
});

describe("isFormPlaced", () => {
  it("finds a form in a catalog document's own sections and in the templates' defaults (T87)", async () => {
    findGlobal.mockImplementation(async ({ slug }: { slug: string }) =>
      slug === "templates"
        ? {
            productPage: { sections: [{ blockType: "newsletter", form: 6 }] },
            listing: { sections: [{ blockType: "formBlock", form: { id: 7 } }] },
          }
        : { newsletter: { form: null } },
    );
    find.mockImplementation(async ({ collection }: { collection: string }) => ({
      docs:
        collection === "products"
          ? [{ sections: [{ blockType: "formBlock", form: 8 }, { blockType: "faq" }] }]
          : collection === "collections"
            ? [{ sections: [{ blockType: "newsletter", form: 9 }] }]
            : [],
    }));
    for (const id of [6, 7, 8, 9]) expect(await isFormPlaced(reader, id)).toBe(true);
    expect(await isFormPlaced(reader, 10)).toBe(false);
    // Only documents that show their own sections, and that Medusa has not deleted.
    for (const collection of ["products", "categories", "collections"]) {
      expect(find).toHaveBeenCalledWith(
        expect.objectContaining({
          collection,
          where: {
            and: [{ sectionsMode: { equals: "own" } }, { deletedInMedusa: { not_equals: true } }],
          },
          draft: false,
          user: null,
        }),
      );
    }
  });

  it("finds the footer's newsletter and each form in a page's blocks", async () => {
    findGlobal.mockResolvedValue({ newsletter: { form: 1 } });
    find.mockResolvedValue({
      docs: [
        {
          layout: [
            { blockType: "newsletter", form: 1 },
            { blockType: "formBlock", form: { id: 2 } },
            { blockType: "richText" },
          ],
        },
        { layout: null },
        { layout: [{ blockType: "formBlock", form: 3 }] },
      ],
    });
    for (const id of [1, 2, 3]) expect(await isFormPlaced(reader, id)).toBe(true);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ collection: "pages", draft: false, user: null, depth: 0 }),
    );
  });

  it("finds a form in a page's own layout per language, and not in the shared one it no longer draws (T88)", async () => {
    findGlobal.mockResolvedValue({ newsletter: { form: null } });
    find.mockResolvedValue({
      docs: [
        {
          layoutPerLanguage: true,
          layout: [{ blockType: "formBlock", form: 4 }],
          localizedLayout: [{ blockType: "formBlock", form: 5 }],
        },
      ],
    });
    expect(await isFormPlaced(reader, 5)).toBe(true);
    expect(await isFormPlaced(reader, 4)).toBe(false);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { layoutPerLanguage: true, layout: true, localizedLayout: true },
      }),
    );
  });

  it("finds no form with no footer signup and no page with a form", async () => {
    findGlobal.mockResolvedValue({ newsletter: { form: null } });
    find.mockResolvedValue({ docs: [{ layout: [{ blockType: "spacer" }] }] });
    expect(await isFormPlaced(reader, 1)).toBe(false);
  });

  it("trusts the cached list for a form in it, and coalesces/throttles uncached refreshes per locale (SEC-06)", async () => {
    let clock = 10_000;
    const now = () => clock;
    cached = [1];
    expect(await isFormPlaced(reader, 1, { now })).toBe(true);
    expect(find).not.toHaveBeenCalled();

    // `{ refresh: false }` skips uncached scan when missing from cache.
    expect(await isFormPlaced(reader, 9, { refresh: false, now })).toBe(false);
    expect(find).not.toHaveBeenCalled();

    // Published a moment ago: concurrent misses coalesce into ONE uncached scan.
    findGlobal.mockResolvedValue({ newsletter: {} });
    find.mockResolvedValue({ docs: [{ layout: [{ blockType: "formBlock", form: 9 }] }] });
    const [foundNine, missingEight] = await Promise.all([
      isFormPlaced(reader, 9, { now }),
      isFormPlaced(reader, 8, { now }),
    ]);
    expect([foundNine, missingEight]).toEqual([true, false]);
    const callsAfterFirst = find.mock.calls.length;
    expect(callsAfterFirst).toBe(4);

    // Subsequent misses within the 30 s cooldown reuse the refreshed list without hitting Payload.
    clock += PLACED_FORMS_REFRESH_COOLDOWN_MS - 1;
    expect(await isFormPlaced(reader, 999, { now })).toBe(false);
    expect(await isFormPlaced(reader, 9, { refresh: false, now })).toBe(true);
    expect(find.mock.calls.length).toBe(callsAfterFirst);

    // Once cooldown expires, a miss triggers one fresh scan.
    clock += 1;
    expect(await isFormPlaced(reader, 999, { now })).toBe(false);
    expect(find.mock.calls.length).toBe(callsAfterFirst * 2);
  });

  it("finds no form without a content database", async () => {
    cached = null;
    expect(await isFormPlaced(reader, 1)).toBe(false);
    expect(find).not.toHaveBeenCalled();
  });
});
