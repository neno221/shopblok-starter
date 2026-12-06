import { firstVariant } from "@shopblok/registry/contracts";
import { QUICK_CART_OPTIONS, QUICK_VIEW_OFF } from "../../lib/cms/template-options";
import { siteText } from "../../lib/site";
import { lexicalParagraphs } from "./email-templates";
import { seededNewsletterId } from "./forms";
import type { Payload } from "payload";
import type { SeedGlobal } from "./types";
import type { Seeded } from "./values";

/** The seeded markets' languages, English first (the fallback every other one reads). */
const SEEDED_LANGUAGES = ["en", "el", "de", "fr"] as const;

type Text = ReturnType<typeof siteText>;

/** A localized value in every seeded language, from `site.ts`'s texts. */
const localized = <T>(pick: (text: Text) => T): Record<string, T> =>
  Object.fromEntries(SEEDED_LANGUAGES.map((language) => [language, pick(siteText(language))]));

const seeded = <T>(value: T): Seeded<T> => ({ value });

/** A custom link to a path in the market, its label in every language. */
const customLink = (url: string, label: (text: Text) => string) => ({
  link: { type: "custom", url, label: localized(label) },
});

/**
 * The header as M3 drew it (D78, T61 step 6): classic, the announcement in four languages, and
 * Medusa's categories as the navigation. `site.ts` keeps the same values as the defaults for a
 * build with no database.
 */
export const headerSeed: SeedGlobal = {
  global: "header",
  fields: () => ({
    design: seeded("classic"),
    "announcement.message": seeded(localized((text) => text.announcement)),
    "announcement.dismissible": seeded(true),
    "navigation.source": seeded("categories"),
    "utilities.wishlist": seeded(true),
    sticky: seeded(true),
  }),
};

/**
 * The footer as M3 drew it: multi-column, `footerColumns`' "Shop" (the categories) and "Help"; and
 * since T67 the newsletter, the seeded "Newsletter" form (`seedForms` runs first), its consent
 * sentence linking `/privacy` (the page T65 seeds).
 */
export const footerSeed: SeedGlobal = {
  global: "footer",
  fields: async (payload) => {
    const newsletter = await seededNewsletterId(payload);
    return {
      design: seeded("multi-column"),
      columns: seeded([
        {
          title: localized((text) => text.shop),
          categories: true,
          links: [customLink("/store", (text) => text.allProducts)],
        },
        {
          title: localized((text) => text.help),
          links: [
            customLink("/account", (text) => text.account),
            customLink("/cart", (text) => text.cart),
            customLink("/order/lookup", (text) => text.orderLookup),
          ],
        },
      ]),
      marketSwitcher: seeded(true),
      ...(newsletter === undefined
        ? {}
        : {
            "newsletter.form": seeded(newsletter),
            // A footer saved before T67 reads the column's default, `type: "reference"` with no
            // page: nobody chose it, so the seed's link replaces it.
            "newsletter.privacy": {
              value: { type: "custom", url: "/privacy" },
              before: [{ type: "reference" }],
            },
          }),
    };
  },
};

/** A seeded page's id (`pagesSeed` runs first), or none if it is not there. */
async function seededPageId(payload: Payload, key: string): Promise<number | undefined> {
  const { docs } = await payload.find({
    collection: "pages",
    where: { seedKey: { equals: key } },
    depth: 0,
    limit: 1,
    pagination: false,
    overrideAccess: true,
  });
  return docs[0]?.id;
}

/**
 * The site settings: the store's name and the product page's texts from `site.ts` in four
 * languages (T69 reads them), since T65 the seeded Home as the homepage (D80), since T113 the
 * shop's description (the home's line) for the pages that set none, and since T122 the seeded
 * reviews policy link (D160).
 */
export const siteSettingsSeed: SeedGlobal = {
  global: "site-settings",
  fields: async (payload) => {
    const [home, reviewsPolicy] = await Promise.all([
      seededPageId(payload, "home"),
      seededPageId(payload, "reviews-policy"),
    ]);
    return {
      storeName: seeded("Shopblok"),
      productNotes: seeded(localized((text) => text.productNotes.map((note) => ({ note })))),
      deliveryAndReturns: seeded(localized((text) => lexicalParagraphs(text.delivery))),
      // T113: the description of every page that has none of its own (D82: the listings, the CMS
      // pages, the journal, the cart); Lighthouse's SEO audit asks each page for one.
      "seo.description": seeded(localized((text) => text.hero.text)),
      ...(home === undefined ? {} : { homepage: seeded(home) }),
      ...(reviewsPolicy === undefined
        ? {}
        : {
            reviewsPolicy: {
              value: {
                type: "reference",
                reference: { relationTo: "pages", value: reviewsPolicy },
              },
              before: [{ type: "reference" }],
            },
          }),
    };
  },
  perLocale: ["productNotes"],
};

/**
 * The product page's default sections (D104, T87): one `uspBar` with the shop's promises in four
 * languages (`site.ts`), as Payload stores the block's defaults (`variant`, `sectionSettings`) so a
 * second run compares equal. The ids are fixed, so each language's texts are the same rows'.
 */
function productSections() {
  const promises = siteText("en").promises;
  return [
    {
      id: "seed-product-usps",
      blockType: "uspBar",
      variant: firstVariant("usp-bar"),
      items: promises.map((promise, index) => ({
        id: `seed-product-usps-${promise.icon}`,
        icon: promise.icon,
        title: localized((text) => text.promises[index]?.title ?? promise.title),
        text: localized((text) => text.promises[index]?.text ?? promise.text),
      })),
      sectionSettings: {
        spacing: "small",
        surface: "default",
        container: "default",
        visibility: "all",
      },
    },
  ];
}

/**
 * The templates (D101, T79): every family's first variant, the quick view off, the drawer on a
 * click on the header's cart and the quick cart after an add, which is M4's shop
 * (`TEMPLATE_DEFAULTS` holds the same values for a build with no database), and the newest four
 * as the picks of the drawer with picks (T85), and since T87 the product page's default sections.
 */
export const templatesSeed: SeedGlobal = {
  global: "templates",
  fields: () => ({
    "productPage.variant": seeded(firstVariant("product-detail")),
    "productPage.reviews": seeded(firstVariant("reviews-section")),
    "listing.variant": seeded(firstVariant("product-listing")),
    "listing.card": seeded(firstVariant("product-card")),
    "quickView.variant": seeded(QUICK_VIEW_OFF),
    "cart.variant": seeded(firstVariant("cart")),
    "cart.miniCart": seeded(firstVariant("mini-cart")),
    "cart.quickCart": seeded(QUICK_CART_OPTIONS[0]),
    // T85: the drawer with picks offers the newest four (D101's default).
    "cart.picks.mode": seeded("newest"),
    "cart.picks.limit": seeded(4),
    "checkout.variant": seeded(firstVariant("checkout")),
    "receipt.variant": seeded(firstVariant("receipt")),
    "wishlist.variant": seeded(firstVariant("wishlist")),
    // T87 (D104): what every product shows after its information until an editor says otherwise.
    "productPage.sections": seeded(productSections()),
  }),
};

/** Every global's seed, in the order they run. */
export const SEED_GLOBALS: SeedGlobal[] = [headerSeed, footerSeed, siteSettingsSeed, templatesSeed];
