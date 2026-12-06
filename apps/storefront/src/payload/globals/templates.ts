import type { Condition, Field } from "payload";
import { sectionsBlocks } from "../fields/catalog-sections";
import { productSource } from "../fields/product-source";
import { variantField } from "../fields/variant";
import {
  MINI_CART_PICKS,
  MINI_CART_PAGE,
  QUICK_CART_OPTIONS,
  QUICK_VIEW_CARD,
  QUICK_VIEW_OFF,
} from "../../lib/cms/template-options";
import { contentGlobal } from "./content-global";

/**
 * The `templates` global (D101, SPEC §7.3, Q6): the commerce pages' variants, one tab each, every
 * picker the registry's variant field (D85) with its family's thumbnails. Not localized: a shop's
 * commerce look is the same in every language. Read publicly, edited by staff, drafts with autosave
 * and 50 versions, `revalidateGlobalOnPublish` with `global:templates:<locale>` in every language
 * (`contentGlobal`), and live preview on the newest product's page (`live-preview.ts`). T79 creates
 * the fields below; T84 adds the listing's `card`, T85 the mini cart's `drawer-picks` and its
 * `picks`, T87 the default `sections` of the product page and the listings (D104), whose texts are
 * localized while the blocks are every language's.
 */

/** The quick view's picker shows only when the listing's card is `quick-add` (D101, T84). */
export const withQuickAddCard: Condition = (data) =>
  (data as { listing?: { card?: unknown } } | undefined)?.listing?.card === QUICK_VIEW_CARD;
/** The picks show with the mini cart that draws them (T85, D101). */
export const withDrawerPicks: Condition = (_, sibling) =>
  (sibling as { miniCart?: unknown } | undefined)?.miniCart === MINI_CART_PICKS;

/**
 * The `drawer-picks` mini cart's products (T85, D101): a `productSource` of at most four, the newest
 * four unless an editor says, with no empty behaviour (nothing found is no picks). The shop leaves
 * out what the cart already holds.
 */
const picks: Field = (() => {
  const source = productSource({ max: 4, defaultLimit: 4, empty: false });
  return {
    ...source,
    name: "picks",
    label: "You may also like",
    admin: {
      ...source.admin,
      condition: withDrawerPicks,
      description:
        "Up to four products under the lines of the drawer with picks. A product the cart already holds is left out.",
    },
  };
})();

export const Templates = contentGlobal({
  slug: "templates",
  label: "Templates",
  description:
    "How the product page, the listings, the cart, the checkout and the receipt look, in every market.",
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          name: "productPage",
          label: "Product page",
          fields: [
            variantField({
              family: "product-detail",
              label: "Layout",
              description: "Where the pictures, the buy box and the product's information go.",
            }),
            variantField({
              family: "reviews-section",
              name: "reviews",
              label: "Reviews section",
              description:
                "How approved customer reviews are laid out on the product page and its review pages.",
            }),
            {
              name: "express",
              type: "checkbox",
              label: "Express buttons",
              defaultValue: true,
              admin: {
                description:
                  "With Stripe on, show express wallet buttons (Link, Apple Pay, Google Pay) in the buy box for buying the product on its own.",
              },
            } satisfies Field,
            // T87 (D104): what a product whose Sections say "The default sections" shows.
            sectionsBlocks(
              "Shown on every product page after the product's information, before the reviews, unless a product has its own sections or none (its Sections, in Catalog → Products).",
            ),
          ],
        },
        {
          name: "listing",
          label: "Listing",
          fields: [
            variantField({
              family: "product-listing",
              label: "Filter layout",
              description: "The category, collection and store pages, and the search page.",
            }),
            // T84: the grid's card, one of ProductCard's ten (D46), on the listings and the search.
            variantField({
              family: "product-card",
              name: "card",
              label: "Product card",
              description:
                "The card of every product in the listings' and the search page's grids. Quick add puts a button on it; the Quick view tab says what it does.",
            }),
            // T87 (D104): what a category or collection whose Sections say "The default sections"
            // shows. Not on the store's page or the search page, which are no document's.
            sectionsBlocks(
              "Shown on every category's and collection's listing after its results and their pagination, unless it has its own sections or none (its Sections, in Catalog). Not on the store's page or the search page.",
            ),
          ],
        },
        {
          name: "quickView",
          label: "Quick view",
          fields: [
            variantField({
              family: "quick-view",
              label: "Quick view",
              before: [{ value: QUICK_VIEW_OFF, label: "Off" }],
              defaultValue: QUICK_VIEW_OFF,
              // D101: it opens from the quick-add card's button only, so it shows with that card.
              condition: withQuickAddCard,
              // T83: the card's button opens it, in the listings and the search page.
              description:
                "What the quick-add card's button opens in the listings and the search page: the product's pictures and buy box over the page. Off: the button opens the product page.",
            }),
          ],
        },
        {
          name: "cart",
          label: "Cart",
          fields: [
            variantField({ family: "cart", label: "Cart page" }),
            {
              name: "express",
              type: "checkbox",
              label: "Express buttons",
              defaultValue: true,
              admin: {
                description:
                  "With Stripe on, show express wallet buttons (Link, Apple Pay, Google Pay) in the cart page's summary.",
              },
            } satisfies Field,
            variantField({
              family: "mini-cart",
              name: "miniCart",
              label: "A click on the header's cart opens",
              after: [{ value: MINI_CART_PAGE, label: "Cart page" }],
            }),
            picks,
            {
              name: "quickCart",
              type: "radio",
              label: "After an add on a product page",
              required: true,
              defaultValue: QUICK_CART_OPTIONS[0],
              options: [
                { value: QUICK_CART_OPTIONS[0], label: "The quick cart, on the line just added" },
                { value: QUICK_CART_OPTIONS[1], label: "Off" },
              ],
            } satisfies Field,
          ],
        },
        {
          name: "checkout",
          label: "Checkout",
          fields: [
            variantField({
              family: "checkout",
              label: "Layout",
              // T86 (D101): the express rail; Stripe's Express Checkout Element fills it (M6 T102),
              // drawn only once it has a wallet to show.
              description:
                "Express rail: with Stripe on, the rail holds its express payment buttons (Link, and Apple Pay or Google Pay where the device has them); with no wallet to show, the checkout looks like the default.",
            }),
          ],
        },
        {
          name: "receipt",
          label: "Receipt",
          fields: [
            variantField({
              family: "receipt",
              label: "Layout",
              description: "The order confirmation and the order's page in the account.",
            }),
          ],
        },
        {
          name: "wishlist",
          label: "Wishlist",
          fields: [
            variantField({
              family: "wishlist",
              label: "Layout",
              description:
                "How saved items are laid out on the wishlist page and the account's wishlist tab.",
            }),
          ],
        },
        {
          name: "comparison",
          label: "Comparison",
          fields: [
            {
              name: "showOptions",
              label: "Show product options",
              type: "checkbox",
              defaultValue: true,
              admin: {
                description: "A row for each of the products' options (colour, size, etc.).",
              },
            },
            {
              name: "showRating",
              label: "Show rating",
              type: "checkbox",
              defaultValue: true,
              admin: {
                description: "Include the rating row when reviews are enabled.",
              },
            },
            {
              name: "rows",
              label: "Specification rows",
              type: "array",
              maxRows: 8,
              labels: { singular: "Row", plural: "Rows" },
              admin: {
                description: "Metadata keys to compare side by side on /compare (up to 8 rows).",
              },
              fields: [
                {
                  name: "key",
                  label: "Metadata key",
                  type: "text",
                  required: true,
                  admin: {
                    description: "The key in the products' metadata in Medusa (material).",
                  },
                },
                {
                  name: "label",
                  label: "Row label",
                  type: "text",
                  localized: true,
                  required: true,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});
