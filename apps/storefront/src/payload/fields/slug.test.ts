import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PayloadRequest } from "payload";
import { describe, expect, it, vi } from "vitest";
import {
  postSlugProblem,
  RESERVED_SEGMENTS,
  slugField,
  slugProblem,
  validateSlug,
  validatePostSlug,
  slugTaken,
} from "./slug";

describe("slugProblem", () => {
  it("takes lower-case letters of any script, digits and single hyphens", () => {
    for (const slug of ["about", "about-us", "team-2", "σχετικά-με-εμάς", "über-uns", "à-propos"]) {
      expect(slugProblem(slug, { topLevel: true }), slug).toBeNull();
    }
  });

  it("refuses capitals, spaces, slashes, dots, underscores and stray hyphens", () => {
    for (const slug of [
      "About",
      "about us",
      "about/team",
      "about.html",
      "about_us",
      "-about",
      "about-",
      "a--b",
      "",
    ]) {
      expect(slugProblem(slug, { topLevel: false }), slug).not.toBeNull();
    }
  });

  it("refuses the shop's own and reserved segments at the top level only", () => {
    for (const slug of RESERVED_SEGMENTS) {
      expect(slugProblem(slug, { topLevel: true }), slug).toMatch(/shop's own addresses/);
      expect(slugProblem(slug, { topLevel: false }), slug).toBeNull();
    }
    expect(RESERVED_SEGMENTS).toEqual(
      expect.arrayContaining([
        "admin",
        "api",
        "next",
        "checkout",
        "compare",
        "wishlist",
        "newsletter",
        "share-image",
        "e2e-cms",
        "e2e-taint",
        "monitoring",
        "ingest",
      ]),
    );
  });

  it("covers every static top-level and market-scoped route directory under src/app/ (M9 T138, LOG-18)", () => {
    const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../app");
    const staticSegments = new Set<string>();
    const collectFirstSegments = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const name = entry.name;
        if (name.startsWith("(") && name.endsWith(")")) {
          // Route group (e.g. `(payload)`, `(storefront)`): transparent in URLs.
          collectFirstSegments(path.join(dir, name));
        } else if (name === "[market]") {
          // Market segment wrapper: static children sit at `{prefix}/{segment}` where top-level CMS pages also live.
          collectFirstSegments(path.join(dir, name));
        } else if (!name.startsWith("[") && !name.startsWith("_")) {
          staticSegments.add(name);
        }
      }
    };
    collectFirstSegments(appDir);
    expect(staticSegments.size).toBeGreaterThan(0);
    const missing = [...staticSegments].filter((segment) => !RESERVED_SEGMENTS.includes(segment));
    expect(missing).toEqual([]);
  });

  it("refuses two letters (a market's segment) at the top level only", () => {
    for (const slug of ["us", "gr", "de", "ελ"]) {
      expect(slugProblem(slug, { topLevel: true }), slug).toMatch(/market's address/);
      expect(slugProblem(slug, { topLevel: false }), slug).toBeNull();
    }
    expect(slugProblem("usa", { topLevel: true })).toBeNull();
    expect(slugProblem("u", { topLevel: true })).toBeNull();
  });
});

type SlugPage = { id: number; slug: Record<string, string>; parent?: number };

describe("validateSlug", () => {
  /** `pages`, as the check's reads find them: `slug` in any language, under the parent. */
  const setup = (pages: SlugPage[] = [], locale = "el") => {
    const req = {
      locale,
      fallbackLocale: "en",
      context: {},
      t: (key: string) => key,
    } as unknown as PayloadRequest;
    type Clause = {
      slug?: { equals: string };
      parent?: { equals?: number; exists?: boolean };
      id?: { equals?: number; not_equals?: number };
    };
    const find = vi.fn(
      async (args: {
        where: Clause & { and?: Clause[] };
        locale: string;
        draft?: boolean;
        req: PayloadRequest;
      }) => {
        args.req.locale = args.locale as PayloadRequest["locale"];
        const clauses = args.where.and ?? [args.where];
        const docs = pages.filter((page) =>
          clauses.every(({ slug, parent, id }) => {
            if (slug && !Object.values(page.slug).includes(slug.equals)) return false;
            if (parent?.exists === false && page.parent !== undefined) return false;
            if (parent?.equals !== undefined && page.parent !== parent.equals) return false;
            if (id?.equals !== undefined && page.id !== id.equals) return false;
            return id?.not_equals === undefined || page.id !== id.not_equals;
          }),
        );
        return { docs };
      },
    );
    req.payload = { config: {}, find } as unknown as PayloadRequest["payload"];
    const options = (data: Record<string, unknown>, id?: number) =>
      ({ id, data, required: true, req }) as unknown as Parameters<typeof validateSlug>[1];
    return { req, find, options };
  };
  const TAKEN = "Another page here already has this slug.";

  it("is the field's check, and Payload's own runs first", async () => {
    expect(slugField()).toMatchObject({ name: "slug", localized: true, required: true });
    expect(slugField().validate).toBe(validateSlug);
    expect(await validateSlug("", setup().options({}))).toBe("validation:required");
  });

  it("refuses a two-letter or reserved slug without a parent, and takes it under one", async () => {
    const { options } = setup();
    expect(await validateSlug("us", options({}))).toMatch(/market's address/);
    expect(await validateSlug("cart", options({ parent: null }))).toMatch(/shop's own/);
    expect(await validateSlug("us", options({ parent: 4 }))).toBe(true);
    expect(await validateSlug("cart", options({ parent: { id: 4 } }))).toBe(true);
  });

  it("looks only at the pages under the same parent, in every language", async () => {
    const { req, find, options } = setup([{ id: 3, parent: 5, slug: { en: "x", el: "team" } }]);
    expect(await validateSlug("team", options({ parent: 4 }, 9))).toBe(true);
    expect(find.mock.calls[0]?.[0]).toMatchObject({
      collection: "pages",
      locale: "all",
      where: {
        and: [{ slug: { equals: "team" } }, { parent: { equals: 4 } }, { id: { not_equals: 9 } }],
      },
    });
    expect(await validateSlug("team", options({ parent: 5 }, 9))).toBe(TAKEN);
    expect(await validateSlug("about", options({}))).toBe(true);
    expect(find.mock.calls.at(-1)?.[0]).toMatchObject({
      where: { and: [{ slug: { equals: "about" } }, { parent: { exists: false } }] },
    });
    expect(req.locale).toBe("el");
  });

  // Bug audit 2026-12-19, H24.
  it("refuses a slug a sibling reads by English's fallback", async () => {
    const { req, options } = setup([{ id: 1, slug: { en: "offers" } }]);
    expect(await validateSlug("offers", options({}, 2))).toBe(TAKEN);
    expect(req.locale).toBe("el");
  });

  it("refuses an English slug where this page would read it beside a sibling's own", async () => {
    const sibling = { id: 1, slug: { en: "y", el: "x" } };
    const without = setup([sibling, { id: 2, slug: { en: "old" } }], "en");
    expect(await validateSlug("x", without.options({}, 2))).toBe(TAKEN);
    expect(without.find.mock.calls[1]?.[0]).toMatchObject({
      where: { id: { equals: 2 } },
      draft: true,
      limit: 1,
    });
    expect(without.req.locale).toBe("en");
    const own = setup([sibling, { id: 2, slug: { en: "old", el: "own" } }], "en");
    expect(await validateSlug("x", own.options({}, 2))).toBe(true);
  });

  it("takes a sibling's English slug where the sibling has its own in the language saved", async () => {
    const { options } = setup([
      { id: 1, slug: { en: "offers", el: "prosfores" } },
      { id: 2, slug: { en: "deals" } },
    ]);
    expect(await validateSlug("offers", options({}, 2))).toBe(true);
  });

  it("skips the read on the hooks' own saves, which change no slug (PR 197 review, item 1)", async () => {
    for (const key of ["resavingBreadcrumbs", "copyingLayoutPerLanguage"]) {
      const { req, find, options } = setup([{ id: 1, slug: { el: "team" } }]);
      Object.assign(req, { context: { [key]: true } });
      expect(await validateSlug("team", options({}, 2)), key).toBe(true);
      expect(find, key).not.toHaveBeenCalled();
      // The format is still checked.
      expect(await validateSlug("us", options({}, 2)), key).toMatch(/market's address/);
    }
  });
});

describe("postSlugProblem (T66)", () => {
  it("takes a page's segments, reserved and two-letter ones too (a post is under /journal)", () => {
    for (const slug of ["autumn-layers", "φροντίδα-πλεκτών", "us", "checkout"])
      expect(postSlugProblem(slug), slug).toBeNull();
  });

  it("refuses what a page's slug refuses, and `page`, the journal's later pages' address", () => {
    expect(postSlugProblem("Autumn Layers")).toMatch(/lower-case letters/);
    expect(postSlugProblem("page")).toMatch(/journal's later pages/);
  });
});

describe("slugTaken (PR 100 review, item 2)", () => {
  it("meets another post's slug in the language being saved", () => {
    expect(slugTaken("welcome", "el", {}, [{ en: "hello", el: "welcome" }])).toBe(true);
    expect(slugTaken("welcome", "el", {}, [{ en: "hello", el: "other" }])).toBe(false);
  });

  it("meets an English slug that another post reads in Greek by fallback", () => {
    // Post A has no Greek slug, so the Greek shop reads `welcome` for it.
    expect(slugTaken("welcome", "el", { en: "hi" }, [{ en: "welcome" }])).toBe(true);
    expect(slugTaken("welcome", "el", {}, [{ en: "welcome", el: "kalos" }])).toBe(false);
  });

  it("meets, when saving English, another post's slug in a language this post has none of its own in", () => {
    expect(slugTaken("welcome", "en", {}, [{ en: "hello", el: "welcome" }])).toBe(true);
    // This post has its own Greek slug: its English one is not read there.
    expect(slugTaken("welcome", "en", { el: "kalos" }, [{ en: "hello", el: "welcome" }])).toBe(
      false,
    );
  });
});

describe("validatePostSlug (T66, M9 T138 / ARCH-09)", () => {
  const options = (
    docs: { id: number; slug: Record<string, string> }[],
    id?: number,
    locale = "el",
  ) => {
    const req = { locale, fallbackLocale: "en", context: {} } as unknown as PayloadRequest;
    // Simulates Payload's indexed `where` filtering and mutating `req.locale`.
    const find = vi.fn(
      async (args: {
        locale: string;
        req: PayloadRequest;
        where?: {
          slug?: { equals?: string };
          id?: { equals?: number; not_equals?: number };
          and?: Array<{
            slug?: { equals?: string };
            id?: { equals?: number; not_equals?: number };
          }>;
        };
      }) => {
        args.req.locale = args.locale as PayloadRequest["locale"];
        const clauses = args.where?.and ?? (args.where ? [args.where] : []);
        const filtered = docs.filter((doc) =>
          clauses.every((clause) => {
            if (clause.id?.equals !== undefined && doc.id !== clause.id.equals) return false;
            if (clause.id?.not_equals !== undefined && doc.id === clause.id.not_equals)
              return false;
            if (clause.slug?.equals !== undefined) {
              return Object.values(doc.slug).includes(clause.slug.equals);
            }
            return true;
          }),
        );
        return { docs: filtered };
      },
    );
    req.payload = { find } as unknown as PayloadRequest["payload"];
    return {
      find,
      req,
      args: { id, req } as unknown as Parameters<typeof validatePostSlug>[1],
    };
  };

  it("queries only matching candidate slugs via indexed where instead of scanning all posts", async () => {
    const { find, args } = options(
      [
        { id: 3, slug: { en: "welcome" } },
        { id: 4, slug: { en: "kalos", el: "kalos" } },
      ],
      4,
      "el",
    );
    expect(await validatePostSlug("welcome", args)).toBe("Another post already has this slug.");
    expect(find).toHaveBeenCalledTimes(1);
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "posts",
        locale: "all",
        overrideAccess: true,
        where: { and: [{ slug: { equals: "welcome" } }, { id: { not_equals: 4 } }] },
      }),
    );

    find.mockClear();
    expect(await validatePostSlug("kalos", args)).toBe(true);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("loads own slugs by PK only when saving default locale AND another post has the same slug", async () => {
    const docs = [
      { id: 3, slug: { en: "hello", el: "welcome" } },
      { id: 4, slug: { en: "old", el: "kalos" } },
    ];
    // Post 4 already has its own Greek slug (`kalos`), so saving English `welcome` does not collide.
    const { find, args } = options(docs, 4, "en");
    expect(await validatePostSlug("welcome", args)).toBe(true);
    expect(find).toHaveBeenCalledTimes(2);
    expect(find.mock.calls[1]?.[0]).toMatchObject({
      collection: "posts",
      where: { id: { equals: 4 } },
      locale: "all",
      limit: 1,
    });

    // When no other post has the slug, skips the second query completely.
    find.mockClear();
    expect(await validatePostSlug("brand-new", args)).toBe(true);
    expect(find).toHaveBeenCalledTimes(1);
  });

  it("leaves the save's language as it was (its read is in every language)", async () => {
    const { req, args } = options([{ id: 3, slug: { en: "hello" } }]);
    expect(await validatePostSlug("welcome", args)).toBe(true);
    expect(req.locale).toBe("el");
  });

  it("takes a free slug, and says why `page` is refused before asking", async () => {
    expect(await validatePostSlug("welcome", options([]).args)).toBe(true);
    const { find, args } = options([]);
    expect(await validatePostSlug("page", args)).toMatch(/journal's later pages/);
    expect(find).not.toHaveBeenCalled();
  });
});
