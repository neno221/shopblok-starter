import {
  AccountNav,
  AddressBook,
  AnnouncementBar,
  BuyBox,
  CartDrawer,
  CheckoutSteps,
  CompareTray,
  CookieConsent,
  ExpressCheckout,
  FilterPanel,
  LoadingSkeleton,
  MarketSuggestion,
  MobileNav,
  MobileStickyATC,
  Navigation,
  OrderSummary,
  OrderTable,
  OrderTimeline,
  PaymentMethodsManager,
  PaymentStep,
  ProductCarousel,
  ProductGallery,
  ProductGrid,
  ProductInfo,
  ProductToolbar,
  QuickCart,
  ReturnRequest,
  ReviewForm,
  ReviewsSection,
  SearchOverlay,
  SizeGuide,
} from "../contracts";
import type { z } from "zod";
import { firstVariant, type VariantOf } from "../contracts/variants";
import type { EntryInput } from "../types";

// SPEC §9.3's organisms, in the navigation's order, each task's after the last (M2 plan, T35 to
// T39). Each is one component with its states, at `@shopblok/ui/organisms/{slug}`, and shows its
// contract. The headers and footers are organisms too, in a group of their own
// (`headers-footers.ts`).

/** An organism that is one component, with its states, at `@shopblok/ui/organisms/{slug}`. */
const organism = <const Slug extends string>(
  slug: Slug,
  label: string,
  name: string,
  contract: z.ZodType,
) =>
  ({
    id: `organisms/${slug}`,
    group: "organisms",
    kind: "organism",
    label,
    component: { module: `@shopblok/ui/organisms/${slug}`, name },
    contract,
  }) as const satisfies EntryInput;

/**
 * T83: a later member of the `quick-view` family (D99): `organisms/quick-view-dialog-<variant>`, its
 * module in `organisms/quick-view/`, the family's contract (the buy box's data).
 */
const quickView = <const V extends VariantOf<"quick-view">>(
  variant: V,
  label: string,
  name: string,
) =>
  ({
    id: `organisms/quick-view-dialog-${variant}`,
    group: "organisms",
    kind: "organism",
    label,
    component: { module: `@shopblok/ui/organisms/quick-view/${variant}`, name },
    contract: BuyBox,
    family: "quick-view",
    variant,
  }) as const satisfies EntryInput;

export const organisms = [
  // T35: navigation.
  organism("announcement-bar", "AnnouncementBar", "AnnouncementBar", AnnouncementBar),
  organism("mega-menu", "MegaMenu", "MegaMenu", Navigation),
  organism("mobile-nav-drawer", "MobileNavDrawer", "MobileNavDrawer", MobileNav),
  organism(
    "market-suggestion-banner",
    "MarketSuggestionBanner",
    "MarketSuggestionBanner",
    MarketSuggestion,
  ),
  // T36: the site's organisms (the footers are in `headers-footers.ts`).
  organism("cookie-consent", "CookieConsent", "CookieConsent", CookieConsent),
  organism("loading-skeletons", "Loading skeletons", "LoadingSkeleton", LoadingSkeleton),
  // T37: the listing.
  organism("search-overlay", "SearchOverlay", "SearchOverlay", SearchOverlay),
  organism("filter-sidebar", "FilterSidebar", "FilterSidebar", FilterPanel),
  organism("filter-drawer", "FilterDrawer", "FilterDrawer", FilterPanel),
  organism("product-toolbar", "ProductToolbar", "ProductToolbar", ProductToolbar),
  organism("product-grid", "ProductGrid", "ProductGrid", ProductGrid),
  organism("product-carousel", "ProductCarousel", "ProductCarousel", ProductCarousel),
  organism("compare-tray", "CompareTray", "CompareTray", CompareTray),
  // T38: the product page.
  organism("product-gallery", "ProductGallery", "ProductGallery", ProductGallery),
  organism("buy-box", "BuyBox", "BuyBox", BuyBox),
  organism("mobile-sticky-atc", "MobileStickyATC", "MobileStickyATC", MobileStickyATC),
  organism(
    "product-info-accordions",
    "ProductInfoAccordions",
    "ProductInfoAccordions",
    ProductInfo,
  ),
  {
    ...organism("reviews-section", "ReviewsSection", "ReviewsSection", ReviewsSection),
    family: "reviews-section",
    variant: firstVariant("reviews-section"),
  },
  // M8 T122: cards layout for product reviews (D162).
  {
    id: "organisms/reviews-section-cards",
    group: "organisms",
    kind: "organism",
    label: "ReviewsSection · Cards",
    component: {
      module: "@shopblok/ui/organisms/reviews-section/cards",
      name: "ReviewsSectionCards",
    },
    contract: ReviewsSection,
    family: "reviews-section",
    variant: "cards",
  },
  // The quick view shows a buy box's data in a dialog, with the gallery beside it.
  // The quick view's first member (D99, D101; `quick-view`, T83 adds two more).
  {
    ...organism("quick-view-dialog", "QuickViewDialog", "QuickViewDialog", BuyBox),
    family: "quick-view",
    variant: firstVariant("quick-view"),
  },
  // T83: the quick view's two other looks (M5 plan §1a), each in `organisms/quick-view/`.
  quickView("drawer", "QuickViewDialog · Drawer", "QuickViewDrawer"),
  quickView("compact", "QuickViewDialog · Compact", "QuickViewCompact"),
  organism("size-guide-dialog", "SizeGuideDialog", "SizeGuideDialog", SizeGuide),
  // T39: the cart, the checkout and the account.
  // What a click on the header's cart opens (D101; `mini-cart`): the drawer, and (T85) the drawer
  // with products to add under the lines, from the `templates` global's `picks`.
  {
    ...organism("cart-drawer", "CartDrawer", "CartDrawer", CartDrawer),
    family: "mini-cart",
    variant: firstVariant("mini-cart"),
  },
  {
    id: "organisms/cart-drawer-picks",
    group: "organisms",
    kind: "organism",
    label: "CartDrawer · Picks",
    component: {
      module: "@shopblok/ui/organisms/mini-cart/drawer-picks",
      name: "MiniCartDrawerPicks",
    },
    contract: CartDrawer,
    family: "mini-cart",
    variant: "drawer-picks",
  },
  organism("quick-cart-dropdown", "QuickCartDropdown", "QuickCartDropdown", QuickCart),
  organism("checkout-steps", "CheckoutSteps", "CheckoutSteps", CheckoutSteps),
  organism("payment-step", "PaymentStep", "PaymentStep", PaymentStep),
  organism("order-summary", "OrderSummary", "OrderSummary", OrderSummary),
  organism("account-nav", "AccountNav", "AccountNav", AccountNav),
  organism("order-timeline", "OrderTimeline", "OrderTimeline", OrderTimeline),
  organism("order-table", "OrderTable", "OrderTable", OrderTable),
  organism("address-book", "AddressBook", "AddressBook", AddressBook),
  organism(
    "payment-methods-manager",
    "PaymentMethodsManager",
    "PaymentMethodsManager",
    PaymentMethodsManager,
  ),
  organism("return-request-form", "ReturnRequestForm", "ReturnRequestForm", ReturnRequest),
  // M8 T121: express checkout box (checkout rail, cart summary, PDP buy box).
  organism("express-checkout", "ExpressCheckout", "ExpressCheckout", ExpressCheckout),
  // M8 T124: writing a product review (D162).
  organism("review-form", "ReviewForm", "ReviewForm", ReviewForm),
] as const satisfies readonly EntryInput[];
