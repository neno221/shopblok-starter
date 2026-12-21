// PR 197 review, item 1: the `req.context` keys of the saves the CMS's hooks make themselves. They are
// apart from those hooks because `fields/slug.ts` reads them too, and `nested-pages.ts` imports it.

/** Set on `nested-pages.ts`'s re-saves of breadcrumbs, so they do not start another round. */
export const RESAVING = "resavingBreadcrumbs";

/** Set on `hooks/layout-per-language.ts`'s copies into other languages, which start nothing. */
export const COPYING = "copyingLayoutPerLanguage";
