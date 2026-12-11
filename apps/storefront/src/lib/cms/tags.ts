import { contentGlobalTags } from "./globals";

/**
 * The tag of a single page's cached read (`cms:page:<id>`, M9 T138 / ARCH-09). Shared across
 * languages because Payload publishes every language at once and English is every language's
 * fallback; body/layout/meta edits revalidate this tag without invalidating unrelated pages or
 * the site-wide path table.
 */
export const pageDocTag = (id: number | string) => `cms:page:${String(id)}`;

/**
 * The tag of a single post's cached read (`cms:post:<id>`, M9 T138 / ARCH-09). Shared across
 * languages; content/meta edits revalidate this tag without invalidating journal lists or other
 * posts.
 */
export const postDocTag = (id: number | string) => `cms:post:${String(id)}`;

/** The list/path tags a page's read carries in one language (D73): its language's, and every reader's. */
export const pageTags = (locale: string) => [`pages:${locale}`, "payload:pages"];

/** The list/slug tags a post's read carries in one language (T66): its language's, and every reader's. */
export const postTags = (locale: string) => [`posts:${locale}`, "payload:posts"];

/**
 * What a change to a document the content globals, the pages' blocks and the posts embed (an
 * upload's file, a catalog document's handle or deletion) refreshes in one language (T61, T63,
 * T66: a post's picture, and the links in its text).
 */
export const embeddingTags = (locale: string) => [
  ...contentGlobalTags(locale),
  ...pageTags(locale),
  ...postTags(locale),
];

/**
 * What a change to a form refreshes in one language (T67): its own reads, and what embeds it: the
 * content globals (the `templates` global's default sections among them), the pages, the posts and,
 * since T87, the catalog's content (`cms:catalog`), whose sections may hold a form (D104).
 */
export const formTags = (locale: string) => [
  `forms:${locale}`,
  ...embeddingTags(locale),
  CATALOG_CONTENT_TAG,
];

/** The synced collections whose documents carry the shop's own content (D83, T69). */
export type CatalogContentSlug = "products" | "categories" | "collections";

const CATALOG_TAG_KIND: Record<CatalogContentSlug, string> = {
  products: "product",
  categories: "category",
  collections: "collection",
};

/**
 * The tag of a catalog document's content read (D73: `cms:product:<handle>`,
 * `cms:category:<handle>`, `cms:collection:<handle>`). One for every language: a save writes the
 * document's content in all of them at once, as far as a reader can tell (English is every
 * language's fallback).
 */
export const catalogContentTag = (slug: CatalogContentSlug, handle: string) =>
  `cms:${CATALOG_TAG_KIND[slug]}:${handle}`;

/** Every catalog content read's tag besides its own: what a replaced upload refreshes. */
export const CATALOG_CONTENT_TAG = "cms:catalog";

/**
 * What a change to a document others embed refreshes in one language: the content globals, the
 * pages and the catalog's content (T61, T63, T69). An upload's file is copied into each read, and a
 * product's, category's or collection's handle and deletion into each link to it (a product's
 * description linking to another product).
 */
export const linkedTags = (locale: string) => [...embeddingTags(locale), CATALOG_CONTENT_TAG];

/** The tag of the redirects' read (D82): a save of a redirect refreshes `/next/redirects`. */
export const REDIRECTS_TAG = "redirects";
