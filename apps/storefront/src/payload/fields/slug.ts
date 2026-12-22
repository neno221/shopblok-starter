import type { PayloadRequest, TextField, TextFieldSingleValidation, Where } from "payload";
import { text } from "payload/shared";
import { pageIdOf } from "../../lib/cms/page-path";
import { COPYING, RESAVING } from "../internal-saves";
import { keepingRequest } from "../keeping-request";
import { DEFAULT_LOCALE } from "../locales";

// D80's slugs: a page's address is its parents' slugs and its own (`/about/team`), in the market's
// language, so a slug is one path segment that every language can write and no route already owns.

/**
 * SPEC §8.1's reserved segments and the shop's own routes under `{m}/`: a top-level page may not
 * take one, or it would hide the shop's page (or be hidden by it).
 */
export const RESERVED_SEGMENTS: readonly string[] = [
  // Reserved: the admin, the APIs, the design system, proxies, test routes and Next's own routes.
  "admin",
  "api",
  "design-system",
  "e2e-cms",
  "e2e-taint",
  "ingest",
  "monitoring",
  "next",
  // The shop's routes (SPEC §8.1, M8 compare/wishlist, newsletter, share-image).
  "account",
  "cart",
  "categories",
  "checkout",
  "collections",
  "compare",
  "forgot-password",
  "journal",
  "login",
  "newsletter",
  "order",
  "products",
  "register",
  "reset-password",
  "search",
  "share-image",
  "store",
  "verify",
  "wishlist",
];

/**
 * Lower-case letters of any script (and their marks), digits and single hyphens between them: `team`,
 * `σχετικά-με-εμάς`, `über-uns`. No capitals, spaces, slashes, dots or underscores, so a path segment
 * reads the same written and encoded.
 */
const SLUG =
  /^[\p{Ll}\p{Lo}\p{Nd}][\p{Ll}\p{Lo}\p{M}\p{Nd}]*(?:-[\p{Ll}\p{Lo}\p{Nd}][\p{Ll}\p{Lo}\p{M}\p{Nd}]*)*$/u;

/** Two letters: a market's segment (`/us`, `/de`), which the proxy reads before any page. */
const MARKET_SEGMENT = /^\p{L}{2}$/u;

/**
 * Why a slug cannot be saved, or `null` when it can. `topLevel`: the page has no parent, so its slug
 * is the first segment of its address and must not be a market's or a route's.
 */
export function slugProblem(slug: string, { topLevel }: { topLevel: boolean }): string | null {
  if (!SLUG.test(slug)) {
    return "Use lower-case letters, digits and hyphens (for example: about-us).";
  }
  if (!topLevel) return null;
  if (RESERVED_SEGMENTS.includes(slug)) {
    return `"${slug}" is one of the shop's own addresses. Choose another slug, or put the page under a parent.`;
  }
  if (MARKET_SEGMENT.test(slug)) {
    return "Two letters are a market's address (like /us). Use a longer slug, or put the page under a parent.";
  }
  return null;
}

/**
 * The `slug` field's check (D80): Payload's own (required, a string) first, then `slugProblem`,
 * then that no other page under the same parent has this slug in the language being saved, so a
 * path names one page.
 */
export const validateSlug: TextFieldSingleValidation = async (value, options) => {
  const base = text(value, options);
  if (base !== true) return base;
  if (typeof value !== "string" || value === "") return true;
  const parent = pageIdOf((options.data as Record<string, unknown> | undefined)?.["parent"]);
  const problem = slugProblem(value, { topLevel: parent === null });
  if (problem !== null) return problem;
  const { req, id } = options;
  // PR 197 review, item 1: the hooks' own saves change no slug, so a clash already stored between
  // two pages must not refuse the publish of the page above them.
  if (req.context?.[RESAVING] === true || req.context?.[COPYING] === true) return true;
  const taken = await siblingSlugTaken(req, {
    slug: value,
    parent,
    id: pageIdOf(id),
    language: typeof req.locale === "string" ? req.locale : DEFAULT_LOCALE,
  });
  return taken ? "Another page here already has this slug." : true;
};

/**
 * Whether another page under `parent` (`null`: the top level) has `slug` where this one would read
 * it in `language`, English's fallback included (`slugTaken`; bug audit 2026-12-19, H24). `own` is
 * the page's slugs by language; left out, the stored ones are read when they matter.
 */
export function siblingSlugTaken(
  req: PayloadRequest,
  {
    slug,
    parent,
    id,
    language,
    own,
  }: {
    slug: string;
    parent: number | null;
    id: number | null;
    language: string;
    own?: SlugsByLanguage;
  },
): Promise<boolean> {
  const where: Where = {
    and: [
      { slug: { equals: slug } },
      parent === null ? { parent: { exists: false } } : { parent: { equals: parent } },
      ...(id === null ? [] : [{ id: { not_equals: id } }]),
    ],
  };
  // The page's latest version: a publish publishes its slugs.
  return takenAmong(req, {
    collection: "pages",
    where,
    value: slug,
    language,
    id,
    own,
    draft: true,
  });
}

/**
 * Why a post's slug cannot be saved, or `null` (T66, D80): a post is at `/journal/<slug>`, so its
 * slug is one segment as a page's is, and not `page`, which the journal's later pages own
 * (`/journal/page/2`, D59).
 */
export function postSlugProblem(slug: string): string | null {
  const problem = slugProblem(slug, { topLevel: false });
  if (problem !== null) return problem;
  return slug === "page"
    ? '"page" is the address of the journal\'s later pages. Choose another slug.'
    : null;
}

/** A page's or post's slugs, by language, as a `locale: "all"` read gives them. */
type SlugsByLanguage = Record<string, string | null | undefined>;

/** The slug a language reads: its own, else the default language's (Payload's fallback). */
const slugIn = (slugs: SlugsByLanguage, language: string): string | undefined =>
  slugs[language] || slugs[DEFAULT_LOCALE] || undefined;

/**
 * Whether saving `value` as the slug in `language` gives a page or post an address another one
 * (`others`: its siblings, or the other posts) already reads (PR 100 review, item 2; bug audit
 * 2026-12-19, H24). A language without a slug of its own reads the default language's, as the shop
 * does, and a `where` in one language would not see that: a Greek slug meets another's English one
 * where that one has no Greek, and an English slug meets the others' slugs in each language this
 * one has no slug of its own in.
 */
export function slugTaken(
  value: string,
  language: string,
  own: SlugsByLanguage,
  others: readonly SlugsByLanguage[],
): boolean {
  const mine: SlugsByLanguage = { ...own, [language]: value };
  const languages = new Set([language]);
  if (language === DEFAULT_LOCALE)
    for (const other of others)
      for (const each of Object.keys(other)) if (!own[each]) languages.add(each);
  return others.some((other) =>
    [...languages].some((each) => slugIn(mine, each) === value && slugIn(other, each) === value),
  );
}

/**
 * Whether one of the documents `where` finds (those with `slug = value` in any language) is read at
 * `value` where this one would be (`slugTaken`). This document's own slugs, when not given, are
 * read by primary key only if a candidate exists and the default language is being saved, the one
 * case they decide; `draft` reads them from its latest version.
 */
function takenAmong(
  req: PayloadRequest,
  {
    collection,
    where,
    value,
    language,
    id,
    own,
    draft,
  }: {
    collection: "pages" | "posts";
    where: Where;
    value: string;
    language: string;
    id: number | null;
    own?: SlugsByLanguage | undefined;
    draft?: boolean;
  },
): Promise<boolean> {
  const slugsOf = (doc: { slug?: unknown }): SlugsByLanguage =>
    doc.slug !== null && typeof doc.slug === "object" ? (doc.slug as SlugsByLanguage) : {};
  return keepingRequest(req, async (req) => {
    const read = async (args: { where: Where; limit: number; draft?: boolean }) => {
      const { docs } = await req.payload.find({
        ...args,
        collection,
        locale: "all",
        depth: 0,
        select: { slug: true },
        pagination: false,
        overrideAccess: true,
        req,
      });
      return docs;
    };
    const others = (await read({ where, limit: 0 })).filter((doc) => doc.id !== id).map(slugsOf);
    if (others.length === 0) return false;
    let mine = own;
    if (mine === undefined && language === DEFAULT_LOCALE && id !== null) {
      const [self] = await read({
        where: { id: { equals: id } },
        limit: 1,
        ...(draft ? { draft } : {}),
      });
      if (self !== undefined) mine = slugsOf(self);
    }
    return slugTaken(value, language, mine ?? {}, others);
  });
}

/**
 * A post's `slug` check: Payload's own first, then `postSlugProblem`, then that no other post
 * reads this slug in a language where this post would (`slugTaken`), so `/journal/<slug>` names one
 * post in every market.
 *
 * Queries only candidate posts matching `slug = value` across locales via the indexed
 * `posts_locales.slug` column (M9 T138, ARCH-09) instead of scanning every post (`takenAmong`).
 */
export const validatePostSlug: TextFieldSingleValidation = async (value, options) => {
  const base = text(value, options);
  if (base !== true) return base;
  if (typeof value !== "string" || value === "") return true;
  const problem = postSlugProblem(value);
  if (problem !== null) return problem;
  const { req, id } = options;
  const self = pageIdOf(id);
  const language = typeof req.locale === "string" ? req.locale : DEFAULT_LOCALE;
  const where: Where =
    self === null
      ? { slug: { equals: value } }
      : { and: [{ slug: { equals: value } }, { id: { not_equals: self } }] };
  const taken = await takenAmong(req, { collection: "posts", where, value, language, id: self });
  return taken ? "Another post already has this slug." : true;
};

/** A post's `slug` (T66, D80): localized, so a Greek post has a Greek address. */
export function postSlugField(): TextField {
  return {
    name: "slug",
    type: "text",
    localized: true,
    required: true,
    index: true,
    validate: validatePostSlug,
    admin: {
      position: "sidebar",
      description:
        "The post's address in the journal, /journal/…: lower-case letters, digits and hyphens.",
    },
  };
}

/** A page's `slug` (D80): localized, so a Greek page has a Greek address. */
export function slugField(): TextField {
  return {
    name: "slug",
    type: "text",
    localized: true,
    required: true,
    index: true,
    validate: validateSlug,
    admin: {
      position: "sidebar",
      description:
        "The page's address under its parent: lower-case letters, digits and hyphens (about-us).",
    },
  };
}
