// D99 & M9 T139 (ARCH-08): pure, zod-free variant lists for every registry family.
// Leaf module with zero imports so UI components (e.g. `AccountTemplate`) can read `VARIANTS`
// without pulling `zod` or the 29 contract schemas into application bundles.
export const VARIANTS = {
  // D46 (T35, T36, T32): the six headers, the five footers and the ten product cards.
  header: ["classic", "centered", "two-tier", "mega-menu", "minimal", "transparent"],
  footer: ["multi-column", "newsletter-first", "minimal", "wordmark", "two-tier"],
  "product-card": [
    "standard",
    "swatches",
    "quick-add",
    "overlay",
    "minimal",
    "horizontal",
    "compact",
    "editorial",
    "bordered",
    "image-swap",
  ],
  // D79 (T63, T64, T66, T67): each block is a family, its first variant `standard`; T80 to T82 add
  // the others (M5 plan §1a).
  "rich-text": ["standard"],
  // T82 (M5 plan §1a): the content and promotion blocks' seventeen more.
  "media-with-text": ["standard", "overlap", "full-bleed"],
  "usp-bar": ["standard", "strip"],
  "logo-cloud": ["standard", "grid"],
  faq: ["standard", "side-heading"],
  testimonials: ["standard", "single", "carousel", "wall"],
  video: ["standard"],
  spacer: ["standard"],
  // T80 (M5 plan §1a): the hero's seven more.
  hero: [
    "standard",
    "overlay",
    "centered",
    "editorial",
    "bento",
    "collection-switcher",
    "product",
    "text",
  ],
  // T81 (M5 plan §1a): the catalog blocks' sixteen more.
  "category-showcase": ["standard", "circles", "bento", "carousel", "list", "banner"],
  "product-collection": [
    "standard",
    "featured-first",
    "editorial",
    "tabs",
    "ranked",
    "with-banner",
    "compact",
    "lookbook",
  ],
  "featured-product": ["standard", "overlay", "gallery"],
  bundle: ["standard", "list"],
  "promo-banner": ["standard", "strip", "ticket", "full-bleed", "countdown", "popup"],
  comparison: ["standard", "cards", "highlight"],
  "collection-spotlight": ["standard", "stacked"],
  "recently-viewed": ["standard"],
  newsletter: ["standard", "split"],
  "form-block": ["standard"],
  "editorial-list": ["standard", "featured"],
  // D99, D101 (T79): the commerce templates' and organisms' families, each starting with what M2
  // and M3 built, which the `templates` global picks from; T83 to T86 add the others.
  // T83: the product page's layouts and the quick view's (M5 plan §1a).
  "product-detail": ["default", "thumbnails-below", "grid", "stacked", "wide", "centered"],
  // T84: the listing's filter layouts (M5 plan §1a), which the search page follows.
  "product-listing": ["default", "top-bar", "drawer", "accordion", "chips", "rail", "inline"],
  "quick-view": ["default", "drawer", "compact"],
  // T85: the cart page's layouts and the mini cart's drawer with picks (M5 plan §1a).
  cart: ["default", "table", "sticky-summary", "focused"],
  "mini-cart": ["drawer", "drawer-picks"],
  // T86: the checkout's and the receipt's layouts (M5 plan §1a).
  checkout: ["default", "one-page", "summary-first", "focused", "express-rail"],
  receipt: ["default", "statement", "timeline-first", "split", "compact", "next-steps"],
  // M8 T122: ReviewsSection's two layouts (D162).
  "reviews-section": ["standard", "cards"],
  // M8 T126: Wishlist page's two layouts (D164, D169).
  wishlist: ["grid", "list"],
} as const satisfies Record<string, readonly [string, ...string[]]>;

/**
 * The product collection's designs that draw the editor's picture (T81): the contract needs it for
 * them, Payload asks for it for them, and the shop resolves it only for them (PR 124 review, item 8).
 */
export const COLLECTION_PICTURE_DESIGNS = ["with-banner", "lookbook"] as const;

/** A family of the registry: a key of `VARIANTS`. */
export type Family = keyof typeof VARIANTS;

/** The values of `family`'s variants, as a type. */
export type VariantOf<F extends Family> = (typeof VARIANTS)[F][number];

/** The family's default: its first variant. */
export const firstVariant = <F extends Family>(family: F): VariantOf<F> =>
  VARIANTS[family][0] as VariantOf<F>;
