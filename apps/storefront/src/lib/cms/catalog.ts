import "server-only";
import type { Payload } from "payload";
import { cmsRead, type CmsQuery } from "./read";
import { catalogContent, type CatalogContent } from "./catalog-content";
import { blocksOf, sectionsModeOf, type StoredSections } from "./catalog-sections";
import { BLOCK_POPULATE, CATALOG_CONTENT_POPULATE } from "./populate";
import { CATALOG_CONTENT_TAG, catalogContentTag, type CatalogContentSlug } from "./tags";

// The catalog's content (D83, T69): the shop's own fields on Medusa's synced documents, read by
// handle in the market's language (D73), with no fallback to English. One cached entry per
// document and language, tagged `cms:<kind>:<handle>` (a save of the document refreshes it,
// `syncedCollection`'s hooks) and `cms:catalog` (a replaced upload, or a renamed or deleted linked
// document, refreshes every one: `linkedTags`). The uploads come populated with what `mediaImage`
// needs and nothing else; a rich text's internal link with its document's handle, whether Medusa
// deleted it, and a page's address (`CMS_PATHS`).

// `meta` is the SEO plugin's group (T68, D82), with its picture populated like the others.
const SELECT: Record<CatalogContentSlug, Record<string, true>> = {
  products: { richDescription: true, gallery: true, meta: true },
  categories: { image: true, banner: true, intro: true, meta: true },
  collections: { image: true, banner: true, intro: true, meta: true },
};

// bug audit 2026-12-19, M20: the pictures of each, read again with the English fallback.
const PICTURES: Record<CatalogContentSlug, Record<string, unknown>> = {
  products: { gallery: true, meta: { image: true } },
  categories: { image: true, banner: true, meta: { image: true } },
  collections: { image: true, banner: true, meta: { image: true } },
};

/**
 * `doc` with its pictures as a read with the English fallback gives them. The content read's
 * `fallbackLocale: false` reaches the populated uploads too, so a picture with an English alt only
 * had an empty one, and an English-only `meta.image` (localized) was lost. A read after the first
 * one, not beside it: the pool is small.
 */
async function withPictures(
  payload: Payload,
  query: CmsQuery,
  slug: CatalogContentSlug,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { docs } = await payload.find({
    collection: slug,
    ...query,
    locale: query.locale as never,
    where: { id: { equals: doc["id"] } },
    depth: 1,
    select: PICTURES[slug] as never,
    populate: CATALOG_CONTENT_POPULATE as never,
    limit: 1,
    pagination: false,
  });
  const pictures = docs[0] as Record<string, unknown> | undefined;
  if (pictures === undefined) return doc;
  const { meta: picturesMeta, ...fields } = pictures;
  const meta = doc["meta"] as Record<string, unknown> | undefined;
  const image = (picturesMeta as Record<string, unknown> | undefined)?.["image"];
  return { ...doc, ...fields, meta: { ...meta, image } };
}

function readContent<S extends CatalogContentSlug>(slug: S) {
  return cmsRead(
    async (
      payload: Payload,
      query: CmsQuery,
      handle: string,
    ): Promise<CatalogContent<S> | null> => {
      const { docs } = await payload.find({
        collection: slug,
        ...query,
        locale: query.locale as never,
        // Not D73's English fallback: a text not written in the market's language is not set there,
        // and the page shows Medusa's, which is translated (D83). The pictures are read again below.
        fallbackLocale: false,
        // A handle Medusa freed by deleting its document can be taken by a new one: the live one.
        where: { and: [{ handle: { equals: handle } }, { deletedInMedusa: { not_equals: true } }] },
        depth: 1,
        select: SELECT[slug] as never,
        populate: CATALOG_CONTENT_POPULATE as never,
        sort: "-updatedAt",
        limit: 1,
        pagination: false,
      });
      const doc = docs[0] as Record<string, unknown> | undefined;
      if (doc === undefined) return null;
      const translated = query.locale !== query.fallbackLocale;
      return catalogContent(slug, translated ? await withPictures(payload, query, slug, doc) : doc);
    },
    {
      name: `cms:catalog:${slug}`,
      tags: (_locale, handle) => [catalogContentTag(slug, handle), CATALOG_CONTENT_TAG],
    },
  );
}

/**
 * A product's, a category's or a collection's content by its handle, in the market's language:
 * `null` when Payload has no live document with that handle (the sync has not written it yet),
 * or with no database (the build's stand-in), and the page shows Medusa's alone.
 */
export const readProductContent = readContent("products");
export const readCategoryContent = readContent("categories");
export const readCollectionContent = readContent("collections");

/**
 * The sections of a product, a category or a collection (D104, T87): its `sectionsMode` and its own
 * blocks, by its handle, in the market's language. A read of its own, at depth 1 with references
 * bounded by `BLOCK_POPULATE` (M9 T138, ARCH-09): uploads, forms, pages, posts, and synced catalog
 * documents (`medusaId`, `handle`, `deletedInMedusa`, including M8 `testimonials`). Unlike the
 * content read's texts, a block's texts fall back to English (D73), as a page's blocks do: there is
 * no Medusa text to show instead. The same tags as the content read: a save of the document
 * (`cms:<kind>:<handle>`), and a replaced upload, a renamed or deleted linked document or a changed
 * form (`cms:catalog`: `linkedTags`, `formTags`). `null` when Payload has no live document with
 * that handle, or with no database.
 */
function readSections(slug: CatalogContentSlug) {
  return cmsRead(
    async (payload: Payload, query: CmsQuery, handle: string): Promise<StoredSections | null> => {
      const { docs } = await payload.find({
        collection: slug,
        ...query,
        locale: query.locale as never,
        where: { and: [{ handle: { equals: handle } }, { deletedInMedusa: { not_equals: true } }] },
        depth: 1,
        select: { sectionsMode: true, sections: true } as never,
        populate: BLOCK_POPULATE as never,
        sort: "-updatedAt",
        limit: 1,
        pagination: false,
      });
      const doc = docs[0] as Record<string, unknown> | undefined;
      return doc === undefined
        ? null
        : { mode: sectionsModeOf(doc["sectionsMode"]), sections: blocksOf(doc["sections"]) };
    },
    {
      name: `cms:catalog:${slug}:sections`,
      tags: (_locale, handle) => [catalogContentTag(slug, handle), CATALOG_CONTENT_TAG],
    },
  );
}

export const readProductSections = readSections("products");
export const readCategorySections = readSections("categories");
export const readCollectionSections = readSections("collections");

/** Each synced collection's sections read, for the pages (`catalog-sections.tsx`) and the tab route (`block-tab.ts`). */
export const OWN_SECTIONS = {
  products: readProductSections,
  categories: readCategorySections,
  collections: readCollectionSections,
} as const satisfies Record<CatalogContentSlug, unknown>;
