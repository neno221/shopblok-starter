import type { AccessArgs, PayloadRequest } from "payload";
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag: (...args: unknown[]) => revalidateTag(...args) }));

import { LANGUAGES } from "../locales";
import { Pages } from "./pages";

const as = (user: unknown) => ({ req: { user } as PayloadRequest }) as AccessArgs;

describe("Pages access", () => {
  it("shows the version history (every draft) to staff only", () => {
    const readVersions = Pages.access?.readVersions;
    // Unset, Payload's `executeAccess` lets any signed-in user through, an API key included.
    expect(readVersions).toBeTypeOf("function");
    expect(readVersions?.(as({ collection: "users", id: 2, role: "editor" }))).toBe(true);
    expect(readVersions?.(as({ collection: "integrations", id: 1, role: "medusa-sync" }))).toBe(
      false,
    );
    expect(readVersions?.(as(null))).toBe(false);
  });
});

describe("Pages revalidation (M9 T138, ARCH-09)", () => {
  const findOne = vi.fn();
  const request = () =>
    ({
      locale: "en",
      context: {},
      payload: {
        logger: { warn: vi.fn() },
        db: { findOne },
        findByID: vi.fn().mockResolvedValue(null),
      },
    }) as unknown as PayloadRequest;
  const collection = { slug: "pages", versions: Pages.versions };
  const EVERY_PAGE_LIST_TAG = [...LANGUAGES.map((locale) => `pages:${locale}`), "payload:pages"];
  const revalidated = () => revalidateTag.mock.calls.map(([tag]) => tag as string).sort();

  beforeEach(() => {
    revalidateTag.mockReset();
    findOne.mockReset();
  });

  it("emits only cms:page:<id> on a body-only publish of an already-published page", async () => {
    const live = {
      id: 9,
      _status: "published",
      slug: { en: "about" },
      parent: null,
      title: { en: "About" },
    };
    findOne.mockResolvedValueOnce(live).mockResolvedValueOnce(live);
    const req = request();
    const doc = { id: 9, _status: "published", layout: [{ blockType: "richText" }] };
    for (const hook of Pages.hooks?.beforeChange ?? [])
      await hook({
        collection,
        data: doc,
        originalDoc: { id: 9 },
        req,
        context: {},
        operation: "update",
      } as never);
    for (const hook of Pages.hooks?.afterChange ?? [])
      await hook({
        collection,
        doc,
        previousDoc: {},
        req,
        context: { resavingBreadcrumbs: true },
        operation: "update",
      } as never);
    expect(revalidated()).toEqual(["cms:page:9"]);
  });

  it("emits cms:page:<id> and list tags when slug, parent, title, or published status changes", async () => {
    findOne
      .mockResolvedValueOnce({
        id: 9,
        _status: "published",
        slug: { en: "about" },
        parent: null,
        title: { en: "About" },
      })
      .mockResolvedValueOnce({
        id: 9,
        _status: "published",
        slug: { en: "company" },
        parent: null,
        title: { en: "About" },
      });
    const req = request();
    const doc = { id: 9, _status: "published", slug: "company" };
    for (const hook of Pages.hooks?.beforeChange ?? [])
      await hook({
        collection,
        data: doc,
        originalDoc: { id: 9 },
        req,
        context: {},
        operation: "update",
      } as never);
    for (const hook of Pages.hooks?.afterChange ?? [])
      await hook({
        collection,
        doc,
        previousDoc: {},
        req,
        context: { resavingBreadcrumbs: true },
        operation: "update",
      } as never);
    expect(revalidated()).toEqual(["cms:page:9", ...EVERY_PAGE_LIST_TAG].sort());
  });
});
