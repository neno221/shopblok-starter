/**
 * Shared Payload `populate` projections for depth-1 CMS reads (M9 T138, ARCH-09).
 *
 * Without an explicit `populate` projection, Payload hydrates every field on referenced documents
 * (all media sizes, full product/category rich descriptions and section blocks, nested page
 * layouts, post bodies, form email routing). Projecting only the fields storefront resolvers
 * actually read keeps DB joins and Next.js cache payloads bounded across pages, posts, catalog
 * sections, template sections, and M8 `testimonials` (`source: "reviews"`) references.
 */

/** Fields read from populated `media` uploads (`mediaImage`, `fileOf`, `pictureOf`). */
export const MEDIA_POPULATE = {
  url: true,
  filename: true,
  alt: true,
  width: true,
  height: true,
  mimeType: true,
} as const;

/** Fields read from internal links to synced catalog documents (`CMS_PATHS`, `shellPaths`). */
export const CATALOG_LINK_POPULATE = {
  handle: true,
  deletedInMedusa: true,
} as const;

/**
 * Fields read from synced catalog documents referenced by blocks (commerce sources, featured
 * products, bundles, comparisons, collection spotlights, M8 `testimonials` product/category/
 * collection filters, and internal links).
 */
export const CATALOG_BLOCK_POPULATE = {
  medusaId: true,
  handle: true,
  deletedInMedusa: true,
} as const;

/** Fields read from internal links or parent references to `pages` (`CMS_PATHS`, `pageIdOf`). */
export const PAGE_LINK_POPULATE = {
  title: true,
  slug: true,
  parent: true,
  breadcrumbs: true,
} as const;

/** Projection for catalog document content reads (`readProductContent` / category / collection). */
export const CATALOG_CONTENT_POPULATE = {
  media: MEDIA_POPULATE,
  products: CATALOG_LINK_POPULATE,
  categories: CATALOG_LINK_POPULATE,
  collections: CATALOG_LINK_POPULATE,
  pages: PAGE_LINK_POPULATE,
} as const;

/**
 * Projection for depth-1 reads that include layout/section blocks (`readPageById`,
 * `readProductSections`/`readCategorySections`/`readCollectionSections`, `readTemplateSections`).
 */
export const BLOCK_POPULATE = {
  media: MEDIA_POPULATE,
  products: CATALOG_BLOCK_POPULATE,
  categories: CATALOG_BLOCK_POPULATE,
  collections: CATALOG_BLOCK_POPULATE,
  pages: PAGE_LINK_POPULATE,
  posts: { slug: true },
  forms: { fields: true, submitButtonLabel: true, confirmationMessage: true },
} as const;

/** Projection for depth-1 journal post reads (`readPostPage`, `readPostsWithIds`, `readPostById`). */
export const POST_POPULATE = {
  media: MEDIA_POPULATE,
  products: CATALOG_LINK_POPULATE,
  categories: CATALOG_LINK_POPULATE,
  collections: CATALOG_LINK_POPULATE,
  pages: PAGE_LINK_POPULATE,
  posts: { slug: true },
} as const;
