import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cacheTag = vi.fn();
vi.mock("next/cache", () => ({
  cacheTag: (...args: unknown[]) => cacheTag(...args),
  cacheLife: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const find = vi.fn();
vi.mock("./payload", () => ({ getPayloadClient: async () => ({ find }) }));

import { readPageById, readPageBySlug } from "./pages";
import { BLOCK_POPULATE } from "./populate";
import { pageDocTag, pageTags } from "./tags";

const reader = { market: { language: "el" }, draft: false };

beforeEach(() => {
  vi.stubEnv("PAYLOAD_DATABASE_URL", "postgres://localhost/payload");
  cacheTag.mockClear();
  find.mockReset();
});

describe("CMS page reads with BLOCK_POPULATE and document-scoped tags (M9 T138, ARCH-09)", () => {
  it("readPageById passes BLOCK_POPULATE (covering M8 testimonials relations) and tags cms:page:<id>", async () => {
    find.mockResolvedValue({
      docs: [{ id: 42, title: "About", slug: "about", layout: [], localizedLayout: [] }],
    });

    const page = await readPageById(reader, 42);

    expect(page).toMatchObject({ id: 42, title: "About", slug: "about" });
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "pages",
        where: { id: { equals: 42 } },
        locale: "el",
        depth: 1,
        populate: BLOCK_POPULATE,
      }),
    );
    expect(BLOCK_POPULATE.products).toMatchObject({ medusaId: true, deletedInMedusa: true });
    expect(BLOCK_POPULATE.categories).toMatchObject({ medusaId: true, deletedInMedusa: true });
    expect(BLOCK_POPULATE.collections).toMatchObject({ medusaId: true, deletedInMedusa: true });
    expect(cacheTag).toHaveBeenCalledWith(pageDocTag(42), ...pageTags("el"));
  });

  it("readPageBySlug resolves ID at depth 0 and delegates to readPageById with BLOCK_POPULATE", async () => {
    find.mockResolvedValueOnce({ docs: [{ id: 17 }] }).mockResolvedValueOnce({
      docs: [{ id: 17, title: "Demo", slug: "demo", layout: [], localizedLayout: [] }],
    });

    const page = await readPageBySlug(reader, "demo");

    expect(page).toMatchObject({ id: 17, title: "Demo", slug: "demo" });
    expect(find).toHaveBeenCalledTimes(2);
    expect(find.mock.calls[0]?.[0]).toMatchObject({
      collection: "pages",
      where: { slug: { equals: "demo" } },
      depth: 0,
      select: { slug: true },
    });
    expect(find.mock.calls[1]?.[0]).toMatchObject({
      collection: "pages",
      where: { id: { equals: 17 } },
      depth: 1,
      populate: BLOCK_POPULATE,
    });
    expect(cacheTag.mock.calls).toEqual([[...pageTags("el")], [pageDocTag(17), ...pageTags("el")]]);
  });

  it("returns null without querying Payload when PAYLOAD_DATABASE_URL is empty", async () => {
    vi.stubEnv("PAYLOAD_DATABASE_URL", "");
    expect(await readPageById(reader, 42)).toBeNull();
    expect(await readPageBySlug(reader, "demo")).toBeNull();
    expect(find).not.toHaveBeenCalled();
  });
});
