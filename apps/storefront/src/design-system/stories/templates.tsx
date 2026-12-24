// Ours (T48, SETUP.md "The shell (T48)"; D56, D45, D51). The stories of the templates: a page's
// content between the header and the footer, which the layout draws. The live render is the page:
// the template inside the classic header and the multi-column footer of the commerce fixtures, so
// the picture is what a shopper sees, with the template's content from `pageFixtures[ctx.locale]`
// and its words from `catalogs[ctx.locale].templates`. The states draw the template alone. The DS
// frame is the page's `<main>`, so a template is drawn as a `div` here (`as="div"`) with an id of
// its own, which the live header's skip link targets. Every link is drawn with `prefetch={false}`.
import {
  commerceFixtures,
  fixtureNow,
  markets,
  pageFixtures,
  sectionFixtures,
} from "@shopblok/fixtures";
import { catalogs } from "@shopblok/i18n";
import type { EntryId } from "@shopblok/registry";
import { Button } from "@shopblok/ui/atoms/button";
import { PaymentIcon } from "@shopblok/ui/atoms/payment-icon";
import { FooterMultiColumn } from "@shopblok/ui/organisms/footer/multi-column";
import { HeaderClassic } from "@shopblok/ui/organisms/header/classic";
import { AccountTemplate, accountCopy, type AccountErrors } from "@shopblok/ui/templates/account";
import { AuthTemplate, authCopy, type AuthErrors } from "@shopblok/ui/templates/auth";
import { CartTemplate, cartCopy } from "@shopblok/ui/templates/cart";
import {
  CheckoutTemplate,
  checkoutCopy,
  type CheckoutErrors,
} from "@shopblok/ui/templates/checkout";
import { CmsPageTemplate } from "@shopblok/ui/templates/cms-page";
import { compareCopy, CompareTemplate } from "@shopblok/ui/templates/compare";
import { ErrorTemplate } from "@shopblok/ui/templates/error";
import { HomeTemplate, homeCopy } from "@shopblok/ui/templates/home";
import { JournalTemplate, journalCopy } from "@shopblok/ui/templates/journal";
import { NotFoundTemplate } from "@shopblok/ui/templates/not-found";
import {
  OrderConfirmationTemplate,
  orderConfirmationCopy,
} from "@shopblok/ui/templates/order-confirmation";
import { OrderLookupTemplate, orderLookupCopy } from "@shopblok/ui/templates/order-lookup";
import { PostTemplate, postCopy } from "@shopblok/ui/templates/post";
import {
  ProductDetailTemplate,
  productDetailCopy,
  type ProductDetailIds,
} from "@shopblok/ui/templates/product-detail";
import { ProductListingTemplate, productListingCopy } from "@shopblok/ui/templates/product-listing";
import { SearchResultsTemplate, searchResultsCopy } from "@shopblok/ui/templates/search-results";
import { WishlistTemplate, wishlistCopy } from "@shopblok/ui/templates/wishlist";
import { WishlistList } from "@shopblok/ui/templates/wishlist/list";
import { WriteReviewTemplate, writeReviewCopy } from "@shopblok/ui/templates/write-review";
import type {
  ProductDetailPage,
  ProductListingPage,
  VariantOf,
} from "@shopblok/registry/contracts";
import type { ReactNode } from "react";
import type { DsContext, DsStory } from "../types";
import { hero, mediaWithText, richText } from "./sections";

const lang = (ctx: DsContext) => ctx.fixture.market.htmlLang;

/** The page around a template: the fixtures' classic header and multi-column footer. */
function page(ctx: DsContext, mainId: string, content: ReactNode) {
  const { header, footer } = commerceFixtures[ctx.locale];
  const catalog = catalogs[ctx.locale];
  return (
    <div className="flex flex-col">
      <HeaderClassic
        {...header.content}
        copy={catalog.organisms}
        marketSwitcherCopy={catalog.molecules.marketSwitcher}
        locale={lang(ctx)}
        prefetch={false}
        mainId={mainId}
        sticky={false}
      />
      {content}
      <FooterMultiColumn
        {...footer.content}
        copy={catalog.organisms.footer}
        newsletterCopy={catalog.molecules.newsletterForm}
        marketSwitcherCopy={catalog.molecules.marketSwitcher}
        locale={lang(ctx)}
        prefetch={false}
      />
    </div>
  );
}

const notFound = (ctx: DsContext, mainId: string, over: { searchHref?: string | null } = {}) => {
  const { searchHref, ...fixture } = pageFixtures[ctx.locale].notFound;
  const search = over.searchHref === null ? undefined : (over.searchHref ?? searchHref);
  return (
    <NotFoundTemplate
      {...fixture}
      {...(search === undefined ? {} : { searchHref: search })}
      copy={catalogs[ctx.locale].templates.notFound}
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
};

const error = (ctx: DsContext, mainId: string, retry: boolean) => (
  <ErrorTemplate
    {...pageFixtures[ctx.locale].error}
    copy={catalogs[ctx.locale].templates.error}
    {...(retry
      ? {
          retry: (
            <Button size="lg" data-slot="error-retry">
              {catalogs[ctx.locale].templates.error.retry}
            </Button>
          ),
        }
      : {})}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

/** A state's own ids, so two product pages on one DS page link nothing of each other's. */
const idsFor = (prefix: string): ProductDetailIds => ({
  form: `${prefix}-buy-box`,
  options: `${prefix}-buy-box-options`,
  button: `${prefix}-buy-box-add`,
  title: `${prefix}-title`,
  reviews: `${prefix}-reviews`,
});

type ProductDetailVariant = "default" | "chosen" | "long" | "no-related" | "rich" | "single";

/** The fixture's product page, changed for a state. */
function productDetailContent(ctx: DsContext, state: ProductDetailVariant): ProductDetailPage {
  const base = pageFixtures[ctx.locale].productDetail;
  const fixtures = commerceFixtures[ctx.locale];
  if (state === "chosen") {
    const { productPage } = fixtures;
    return {
      ...base,
      gallery: productPage.gallery.chosen,
      buyBox: productPage.buyBox.ready,
      sticky: productPage.sticky.ready,
    };
  }
  if (state === "long") {
    const title = fixtures.long.product.title;
    return {
      ...base,
      breadcrumbs: { ...base.breadcrumbs, current: title },
      gallery: { ...base.gallery, title },
      buyBox: { ...base.buyBox, product: { ...base.buyBox.product, title } },
      sticky: { ...base.sticky, title },
    };
  }
  if (state === "no-related") {
    const { related: _related, ...rest } = base;
    return rest;
  }
  if (state === "single") {
    const gallery = fixtures.productPage.gallery.single;
    const product = { ...base.buyBox.product, media: gallery.media };
    return { ...base, gallery, buyBox: { ...base.buyBox, product } };
  }
  if (state === "rich") {
    const sections = base.info.sections.map((section) =>
      section.id === "description" ? { ...section, blocks: [{ kind: "rich" as const }] } : section,
    );
    return { ...base, info: { sections } };
  }
  return base;
}

/**
 * An editor's rich description (T69), as the shop's Lexical renderer draws it: the fixture's own
 * words, as a paragraph, a heading under the section's, a list and a paragraph with a strong word.
 */
function richDescription(ctx: DsContext): ReactNode {
  const { sections } = pageFixtures[ctx.locale].productDetail.info;
  const paragraphs = sections.flatMap((section) =>
    section.id === "description"
      ? section.blocks.flatMap((block) => (block.kind === "text" ? block.paragraphs : []))
      : [],
  );
  const details = sections.find((section) => section.id === "details");
  const care = details?.blocks.flatMap((block) => (block.kind === "list" ? block.items : [])) ?? [];
  const [first, ...rest] = paragraphs;
  return (
    <>
      <p>{first}</p>
      <h3>{details?.title}</h3>
      <ul>
        {care.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {rest.map((paragraph) => (
        <p key={paragraph}>
          <strong>{paragraph}</strong>
        </p>
      ))}
    </>
  );
}

const productDetail = (
  ctx: DsContext,
  mainId: string,
  state: ProductDetailVariant,
  variant: VariantOf<"product-detail"> = "default",
) => {
  const content = productDetailContent(ctx, state);
  const href = content.buyBox.product.href;
  return (
    <ProductDetailTemplate
      {...content}
      variant={variant}
      copy={productDetailCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      reviewsHrefFor={(n) => (n === 1 ? href : `${href}?reviews=${n}`)}
      ids={idsFor(mainId)}
      prefetch={false}
      as="div"
      mainId={mainId}
      {...(state === "rich" ? { slots: { richText: { description: richDescription(ctx) } } } : {})}
    />
  );
};

type ProductListingVariant = "default" | "no-filters" | "empty" | "content";

/** The fixture's listing page, changed for a state. */
function productListingContent(ctx: DsContext, state: ProductListingVariant): ProductListingPage {
  const base = pageFixtures[ctx.locale].productListing;
  const { listing } = commerceFixtures[ctx.locale];
  if (state === "no-filters") {
    const { filters: _filters, ...results } = base.results;
    return { ...base, results };
  }
  if (state === "empty") {
    const { filters: _filters, ...results } = base.results;
    return {
      ...base,
      results: {
        ...results,
        toolbar: { ...results.toolbar, count: 0 },
        grid: listing.grid.empty,
        page: { page: 1, pageCount: 1 },
      },
    };
  }
  if (state === "content") return pageFixtures[ctx.locale].productListingContent.page;
  return base;
}

/** A page of the listing: the first at its own address, the others by path (D59). */
const listingHrefFor = (base: string) => (n: number) => (n === 1 ? base : `${base}/page/${n}`);

const productListing = (
  ctx: DsContext,
  mainId: string,
  state: ProductListingVariant,
  variant: VariantOf<"product-listing"> = "default",
) => {
  const content = productListingContent(ctx, state);
  const base = content.breadcrumbs.trail.at(-1)?.href ?? "/";
  return (
    <ProductListingTemplate
      {...content}
      variant={variant}
      copy={productListingCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      hrefFor={listingHrefFor(base)}
      prefetch={false}
      as="div"
      mainId={mainId}
      {...(state === "content"
        ? { slots: { intro: <p>{pageFixtures[ctx.locale].productListingContent.intro}</p> } }
        : {})}
    />
  );
};

const searchResults = (ctx: DsContext, mainId: string, empty: boolean) => {
  const base = pageFixtures[ctx.locale].searchResults;
  const { listing } = commerceFixtures[ctx.locale];
  const { filters: _filters, ...unfiltered } = base.results;
  const content = empty
    ? {
        ...base,
        results: {
          ...unfiltered,
          toolbar: { ...unfiltered.toolbar, count: 0 },
          grid: listing.grid.empty,
          page: { page: 1, pageCount: 1 },
        },
      }
    : base;
  const action = content.search.action;
  const query = encodeURIComponent(content.search.query);
  return (
    <SearchResultsTemplate
      {...content}
      copy={searchResultsCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      hrefFor={(n) => (n === 1 ? `${action}?q=${query}` : `${action}?q=${query}&page=${n}`)}
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
};

const home = (ctx: DsContext, mainId: string, variant: "default" | "bare") => {
  const { categories, newArrivals, ...base } = pageFixtures[ctx.locale].home;
  const content = variant === "bare" ? base : { ...base, categories, newArrivals };
  return (
    <HomeTemplate
      {...content}
      copy={homeCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
};

const cart = (
  ctx: DsContext,
  mainId: string,
  state: "full" | "empty" | "error" | "long",
  variant: VariantOf<"cart"> = "default",
) => (
  <CartTemplate
    {...cartContent(ctx, state)}
    variant={variant}
    {...(state === "error"
      ? { error: "rejected" as const, promoError: "invalid" as const, promoCode: "WELCOME5" }
      : {})}
    copy={cartCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

/** The cart page's content: the fixture's, or (`long`) its three lines and a fourth (T85). */
function cartContent(ctx: DsContext, state: "full" | "empty" | "error" | "long") {
  const content = pageFixtures[ctx.locale].cart[state === "empty" ? "empty" : "full"];
  if (state !== "long") return content;
  const [first] = content.cart.lines;
  if (first === undefined) return content;
  const fourth = { ...first, id: `${first.id}-4`, variantId: `${first.variantId}-4` };
  const lines = [...content.cart.lines, fourth];
  return {
    ...content,
    cart: {
      ...content.cart,
      lines,
      itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    },
  };
}

/**
 * T85: a layout of the cart page (M5 plan §1a), a member of `cart`. Its live render is the cart
 * with three lines and a code applied; its states are that cart, four lines (where the focused
 * layout puts the way to the checkout at the top too) and the empty cart, which every layout draws
 * as the default does.
 */
function cartLayoutStory(
  variant: Exclude<VariantOf<"cart">, "default">,
  summary: string,
  a11y: string,
): DsStory {
  const id = `template-cart-${variant}`;
  return {
    summary,
    a11y: [
      pageNote,
      a11y,
      "Every change is the default layout's plain form, posting to the same actions without JavaScript, so a shop can change the layout without changing what a shopper can do.",
    ],
    live: (ctx) => page(ctx, id, cart(ctx, id, "full", variant)),
    states: [
      {
        id: "default",
        label: "A cart",
        description: "Three lines with a promotion code applied.",
        render: (ctx) => cart(ctx, `${id}-default`, "full", variant),
      },
      {
        id: "long",
        label: "Four lines",
        description: "One line more than the fixture's three.",
        render: (ctx) => cart(ctx, `${id}-long`, "long", variant),
      },
      {
        id: "empty",
        label: "Empty",
        description: "No line: the empty state and the way back to the shop, as in every layout.",
        render: (ctx) => cart(ctx, `${id}-empty`, "empty", variant),
      },
    ],
    statesLayout: "stack",
  };
}

const checkout = (
  ctx: DsContext,
  mainId: string,
  step: "contact" | "delivery" | "review",
  errors?: CheckoutErrors,
  variant: VariantOf<"checkout"> = "default",
  express?: boolean,
) => (
  <CheckoutTemplate
    {...pageFixtures[ctx.locale].checkout[step]}
    variant={variant}
    {...(variant === "one-page" ? { done: onePageDone(ctx, step, mainId) } : {})}
    {...(express === true ? { slots: { express: <ExpressButtons ctx={ctx} /> } } : {})}
    copy={checkoutCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    now={fixtureNow}
    {...(errors === undefined ? {} : { errors })}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

/**
 * T86: the `one-page` checkout's finished steps for `step` (each before it), their "Edit" links to
 * the steps' anchors under this frame's id.
 */
function onePageDone(ctx: DsContext, step: "contact" | "delivery" | "review", mainId: string) {
  const { contact, delivery } = pageFixtures[ctx.locale].checkoutDone;
  const anchor = (href: string, kind: string) =>
    `${href.split("#")[0] ?? href}#${mainId}-step-${kind}`;
  return {
    ...(step === "contact"
      ? {}
      : { contact: { ...contact, editHref: anchor(contact.editHref, "contact") } }),
    ...(step === "review"
      ? { delivery: { ...delivery, editHref: anchor(delivery.editHref, "delivery") } }
      : {}),
  };
}

/**
 * T86: the express payment buttons the design system puts in the `express-rail` checkout's rail,
 * which Stripe's Express Checkout Element fills in the shop (M6 T102). Each is a button named by
 * its mark; they do nothing here.
 */
function ExpressButtons({ ctx }: { ctx: DsContext }) {
  const brands = catalogs[ctx.locale].atoms.payment;
  return (
    <>
      {(["applepay", "googlepay", "paypal"] as const).map((brand) => (
        <Button key={brand} type="button" variant="outline" size="lg" className="w-full">
          <PaymentIcon brand={brand} label={brands[brand]} size="lg" />
        </Button>
      ))}
    </>
  );
}

/**
 * T86: a layout of the checkout (M5 plan §1a), a member of `checkout`. Its live render and its
 * states are M3's three steps in the layout (`one-page` with the steps before each done).
 */
function checkoutLayoutStory(
  variant: Exclude<VariantOf<"checkout">, "default">,
  summary: string,
  a11y: string[],
  extra: DsStory["states"] = [],
): DsStory {
  const id = `template-checkout-${variant}`;
  const express = variant === "express-rail";
  return {
    summary,
    a11y: [
      pageNote,
      ...a11y,
      "Every step is the default layout's plain form, posting to the same actions without JavaScript, so a shop can change the layout without changing what a shopper can do.",
    ],
    live: (ctx) =>
      page(
        ctx,
        id,
        checkout(
          ctx,
          id,
          variant === "one-page" ? "delivery" : "contact",
          undefined,
          variant,
          express,
        ),
      ),
    states: [
      {
        id: "contact",
        label: "Contact and address",
        description: express
          ? "The first step with the rail's express buttons above it (the design system's: M6 fills them)."
          : "The email and the shipping address, typed.",
        render: (ctx) => checkout(ctx, `${id}-contact`, "contact", undefined, variant, express),
      },
      {
        id: "delivery",
        label: "Delivery and payment",
        description: "Every shipping option (one not available) and the system payment.",
        render: (ctx) => checkout(ctx, `${id}-delivery`, "delivery", undefined, variant),
      },
      {
        id: "review",
        label: "Review",
        description: "What will be ordered, each part with its way back, and “Place order”.",
        render: (ctx) => checkout(ctx, `${id}-review`, "review", undefined, variant),
      },
      ...extra,
    ],
    statesLayout: "stack",
  };
}

/** The DS market's country's time zone (D65), as the shop's markets global seeds it. */
const timeZone = (ctx: DsContext) =>
  markets.countries.find((country) => country.code === ctx.fixture.market.country)?.timeZone;

const orderConfirmation = (
  ctx: DsContext,
  mainId: string,
  variant: VariantOf<"receipt"> = "default",
) => (
  <OrderConfirmationTemplate
    {...pageFixtures[ctx.locale].orderConfirmation}
    variant={variant}
    copy={orderConfirmationCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    timeZone={timeZone(ctx)}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

/**
 * T86: a layout of the receipt (M5 plan §1a), a member of `receipt`. Its live render is the
 * order placed; its states are that receipt and the account's order screen in the same layout,
 * which leaves out the thanks.
 */
function receiptLayoutStory(
  variant: Exclude<VariantOf<"receipt">, "default">,
  summary: string,
  a11y: string[],
): DsStory {
  const id = `template-order-confirmation-${variant}`;
  return {
    summary,
    a11y: [pageNote, ...a11y],
    live: (ctx) => page(ctx, id, orderConfirmation(ctx, id, variant)),
    states: [
      {
        id: "placed",
        label: "Placed",
        description: "The order placed and paid.",
        render: (ctx) => orderConfirmation(ctx, `${id}-placed`, variant),
      },
      {
        id: "account",
        label: "In the account",
        description:
          "The account's order screen in this layout: its own heading and ways on, without the thanks.",
        render: (ctx) => accountOrder(ctx, `${id}-account`, variant),
      },
    ],
    statesLayout: "stack",
  };
}

/** T86: the account's order screen in a receipt's layout. */
function accountOrder(ctx: DsContext, mainId: string, variant: VariantOf<"receipt">) {
  const fixture = pageFixtures[ctx.locale].account.order;
  if (fixture.screen.kind !== "order") throw new Error("the account's order fixture is no order");
  return (
    <AccountTemplate
      {...fixture}
      screen={{ ...fixture.screen, variant }}
      copy={accountCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      timeZone={timeZone(ctx)}
      now={fixtureNow}
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
}

type AuthScreen = keyof (typeof pageFixtures)["en"]["auth"];

const auth = (ctx: DsContext, mainId: string, screen: AuthScreen, errors?: AuthErrors) => (
  <AuthTemplate
    {...pageFixtures[ctx.locale].auth[screen]}
    copy={authCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    {...(errors === undefined ? {} : { errors })}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

type AccountScreen = keyof (typeof pageFixtures)["en"]["account"];

const account = (ctx: DsContext, mainId: string, screen: AccountScreen, errors?: AccountErrors) => (
  <AccountTemplate
    {...pageFixtures[ctx.locale].account[screen]}
    copy={accountCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    timeZone={timeZone(ctx)}
    now={fixtureNow}
    {...(errors === undefined ? {} : { errors })}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

type LookupScreen = keyof (typeof pageFixtures)["en"]["orderLookup"];

const orderLookup = (ctx: DsContext, mainId: string, screen: LookupScreen) => (
  <OrderLookupTemplate
    {...pageFixtures[ctx.locale].orderLookup[screen]}
    copy={orderLookupCopy(catalogs[ctx.locale])}
    locale={lang(ctx)}
    prefetch={false}
    as="div"
    mainId={mainId}
  />
);

type CmsPageState = "nested" | "top-level" | "hero";

/**
 * A CMS page (T65): "Our team" under "About us" with the sample rich text and a media with text;
 * the same page at the top level (no breadcrumbs); and a page that opens with a hero, which takes
 * the heading.
 */
function cmsPage(ctx: DsContext, mainId: string, state: CmsPageState) {
  const { breadcrumbs, ...fixture } = pageFixtures[ctx.locale].cmsPage;
  const copy = catalogs[ctx.locale].molecules.breadcrumbs;
  if (state === "hero") {
    return (
      <CmsPageTemplate {...fixture} heading="hero" copy={copy} as="div" mainId={mainId}>
        {hero(ctx, "section", undefined, 1)}
        {richText(ctx)}
      </CmsPageTemplate>
    );
  }
  return (
    <CmsPageTemplate
      {...fixture}
      {...(state === "nested" ? { breadcrumbs } : {})}
      copy={copy}
      as="div"
      mainId={mainId}
    >
      {richText(ctx)}
      {mediaWithText(ctx, "section", { surface: "muted" })}
    </CmsPageTemplate>
  );
}

type JournalState = "first" | "second" | "empty";

/** The journal's address in the DS market, and a later page's (`/journal/page/2`, D59). */
const journalHrefFor = (base: string) => (n: number) => (n === 1 ? base : `${base}/page/${n}`);

function journal(ctx: DsContext, mainId: string, state: JournalState) {
  const { first, empty } = pageFixtures[ctx.locale].journal;
  const base = `${commerceFixtures[ctx.locale].header.content.homeHref.replace(/\/$/, "")}/journal`;
  const fixture =
    state === "empty"
      ? empty
      : state === "second"
        ? { ...first, posts: first.posts.slice(2), page: { page: 2, pageCount: 2 } }
        : first;
  return (
    <JournalTemplate
      {...fixture}
      copy={journalCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      timeZone={timeZone(ctx)}
      hrefFor={journalHrefFor(base)}
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
}

function post(ctx: DsContext, mainId: string, which: "page" | "long") {
  const { body, ...fixtures } = pageFixtures[ctx.locale].post;
  return (
    <PostTemplate
      {...fixtures[which]}
      copy={postCopy(catalogs[ctx.locale])}
      locale={lang(ctx)}
      timeZone={timeZone(ctx)}
      as="div"
      mainId={mainId}
    >
      {body.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </PostTemplate>
  );
}

type WishlistStoryState = "twelve" | "one" | "empty" | "unavailable" | "guest-no-script";

function wishlistStory(
  ctx: DsContext,
  mainId: string,
  state: WishlistStoryState,
  variant: VariantOf<"wishlist">,
) {
  const fixture = commerceFixtures[ctx.locale];
  const copy = wishlistCopy(catalogs[ctx.locale]);
  const home = fixture.header.content.homeHref.replace(/\/$/, "");
  const continueHref = `${home}/store`;
  const loginHref = `${home}/login?next=${encodeURIComponent(`${home}/wishlist`)}`;
  const sample = fixture.account.wishlist;
  const items =
    state === "twelve"
      ? sample
      : state === "one"
        ? sample.slice(0, 1)
        : state === "unavailable"
          ? [
              sample[0]!,
              {
                id: "prod_unavailable",
                title: copy.wishlist.unavailable,
                href: continueHref,
                choices: [],
                availableInMarket: false,
                inStock: false,
              },
            ]
          : [];
  const Template = variant === "list" ? WishlistList : WishlistTemplate;
  return (
    <Template
      variant={variant}
      items={items}
      continueHref={continueHref}
      loginHref={loginHref}
      mode={state === "guest-no-script" ? "guest" : "customer"}
      noScriptGuest={state === "guest-no-script"}
      copy={copy}
      locale={lang(ctx)}
      addToCartAction="#add-to-cart"
      removeAction="#remove"
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
}

function wishlistStoryEntry(variant: VariantOf<"wishlist">, summary: string): DsStory {
  const id = variant === "list" ? "template-wishlist-list" : "template-wishlist";
  return {
    summary,
    a11y: [
      pageNote,
      "One `<h1>` heading above the saved items, each with plain `<form>` actions (or a “Choose options” link) and product titles appended in visually hidden text.",
      "Every control meets the 44 px minimum target and works without JavaScript for signed-in shoppers.",
    ],
    live: (ctx) => page(ctx, id, wishlistStory(ctx, id, "twelve", variant)),
    states: [
      {
        id: "twelve",
        label: "Twelve products",
        description: "Twelve saved products across in-stock, multi-variant, and sold-out states.",
        render: (ctx) => wishlistStory(ctx, `${id}-twelve`, "twelve", variant),
      },
      {
        id: "one",
        label: "One product",
        description: "A single saved product with a chosen variant.",
        render: (ctx) => wishlistStory(ctx, `${id}-one`, "one", variant),
      },
      {
        id: "empty",
        label: "Empty",
        description: "No saved items: empty state with a link back to the store.",
        render: (ctx) => wishlistStory(ctx, `${id}-empty`, "empty", variant),
      },
      {
        id: "unavailable",
        label: "Product no longer sold",
        description:
          "A product removed from the market shows “No longer available” with “Remove” only.",
        render: (ctx) => wishlistStory(ctx, `${id}-unavailable`, "unavailable", variant),
      },
      {
        id: "guest-no-script",
        label: "Guest without scripts",
        description:
          "Without JavaScript, a guest sees the browser-storage notice and a sign-in link.",
        render: (ctx) => wishlistStory(ctx, `${id}-guest-no-script`, "guest-no-script", variant),
      },
    ],
    statesLayout: "stack",
  };
}

function compare(ctx: DsContext, mainId: string, state: "filled" | "empty") {
  const catalog = catalogs[ctx.locale];
  const copy = compareCopy(catalog);
  const home = commerceFixtures[ctx.locale].header.content.homeHref.replace(/\/$/, "");
  const storeHref = `${home}/store`;
  const base = `${home}/compare`;
  if (state === "empty") {
    return (
      <CompareTemplate
        title={copy.compare.title}
        products={[]}
        rows={[]}
        storeHref={storeHref}
        copy={copy}
        locale={lang(ctx)}
        prefetch={false}
        as="div"
        mainId={mainId}
      />
    );
  }
  const sample = commerceFixtures[ctx.locale].products.slice(0, 3);
  const products = sample.map((item, idx) => {
    const others = sample.filter((_, j) => j !== idx).map((p) => p.id);
    const image = item.images[0];
    return {
      id: item.id,
      handle: item.handle,
      title: item.title,
      href: item.href,
      ...(image === undefined ? {} : { image }),
      price: item.price,
      variantCount: idx === 1 ? 3 : 1,
      ...(idx === 1 ? {} : { variantId: `var_${idx + 1}` }),
      available: idx !== 2,
      removeHref: `${base}?ids=${others.join(",")}`,
    };
  });
  return (
    <CompareTemplate
      title={copy.compare.title}
      products={products}
      // The comparison section's own attribute rows (material, care), one value per column: the
      // template draws price and availability itself.
      rows={sectionFixtures[ctx.locale].comparison.section.rows.slice(1)}
      storeHref={storeHref}
      copy={copy}
      locale={lang(ctx)}
      addToCartAction="#add-to-cart"
      prefetch={false}
      as="div"
      mainId={mainId}
    />
  );
}

const formsNote =
  "Every form is plain and posts without JavaScript (the shop's server actions redirect back). Each field has a visible label; an error is text beside its field, named in its `aria-describedby` before the hint, and a form's failure an alert at the top. A step just done is a polite status.";

/**
 * T84: a filter layout of the listing page (M5 plan §1a), a member of `product-listing`. Its live
 * render is the page with the fixture's two filters chosen, the popovers and panels closed (they
 * open on a press, with no script); its states are the same page with nothing to filter, where
 * every layout draws the products alone.
 */
function listingLayoutStory(
  variant: Exclude<VariantOf<"product-listing">, "default">,
  summary: string,
  a11y: string,
): DsStory {
  const id = `template-product-listing-${variant}`;
  return {
    summary,
    a11y: [
      pageNote,
      a11y,
      "Every layout is the same GET form as the default's sidebar, with the same field names, so the shop's listing island applies it in place and, without JavaScript, it lands on the search page with the same results (D59).",
    ],
    live: (ctx) => page(ctx, id, productListing(ctx, id, "default", variant)),
    states: [
      {
        id: "default",
        label: "Filters chosen",
        description: "The first of two pages, two filters chosen, newest first.",
        render: (ctx) => productListing(ctx, `${id}-default`, "default", variant),
      },
      {
        id: "no-filters",
        label: "Nothing to filter",
        description:
          "No product has anything to filter by: no filters, and the grid takes the width.",
        render: (ctx) => productListing(ctx, `${id}-no-filters`, "no-filters", variant),
      },
    ],
    statesLayout: "stack",
  };
}

/**
 * T83: a product page layout (M5 plan §1a), a member of `product-detail`. Its live render is the
 * page with nothing chosen; its states are a variant chosen (its colour's picture first in the
 * gallery, the pictures unchanged from `md` where they are all drawn) and a product with one
 * picture.
 */
function productDetailStory(
  variant: Exclude<VariantOf<"product-detail">, "default">,
  summary: string,
  a11y: string,
): DsStory {
  const id = `template-product-detail-${variant}`;
  return {
    summary,
    a11y: [
      pageNote,
      "The product's name is the page's one `<h1>`, in the buy box; every section under it has an `<h2>`. The buy box's rating links to the reviews, and the sticky bar's button submits the buy box's form, so both add the same choice.",
      a11y,
    ],
    live: (ctx) => page(ctx, id, productDetail(ctx, id, "default", variant)),
    states: [
      {
        id: "chosen",
        label: "A variant chosen",
        description:
          "`?variant=` named a colour and a size: its picture first in the gallery, its price, “Add to cart”.",
        render: (ctx) => productDetail(ctx, `${id}-chosen`, "chosen", variant),
      },
      {
        id: "single",
        label: "One picture",
        description: "A product with one picture: no carousel, no thumbnails, one picture drawn.",
        render: (ctx) => productDetail(ctx, `${id}-single`, "single", variant),
      },
    ],
    statesLayout: "stack",
  };
}

const pageNote =
  "The template is the page between the header and the footer: in a shop it is the page's one `<main>`, the skip link's target, with the page's only `<h1>`. The icon is decoration and hidden from assistive technology.";
const waysNote =
  "The ways on are links drawn as buttons, at least 44 px tall, in reading order: the first is the primary one. Long words wrap and are never cut.";

export const templateStories = {
  "templates/not-found": {
    summary:
      "The 404 page: “Page not found”, a sentence, and the home page and the search page as the ways on.",
    a11y: [
      pageNote,
      waysNote,
      "Next answers the page with the 404 status, so a crawler drops it; the words are the catalog's in the market's language.",
    ],
    live: (ctx) => page(ctx, "template-not-found", notFound(ctx, "template-not-found")),
    states: [
      {
        id: "default",
        label: "Default",
        description: "The home page and the search page.",
        render: (ctx) => notFound(ctx, "template-not-found-default"),
      },
      {
        id: "no-search",
        label: "Without search",
        description: "A shop with no search page: the home page is the only way on.",
        render: (ctx) => notFound(ctx, "template-not-found-no-search", { searchHref: null }),
      },
    ],
    statesLayout: "stack",
  },
  "templates/error": {
    summary:
      "The error page: “Something went wrong”, a sentence that says what to do, “Try again” and the home page.",
    a11y: [
      pageNote,
      waysNote,
      "The page says nothing about the error: a server error's message never reaches the browser, and its digest means nothing to a shopper. “Try again” is a button (the error boundary's retry), and the home page a link.",
    ],
    live: (ctx) => page(ctx, "template-error", error(ctx, "template-error", true)),
    states: [
      {
        id: "default",
        label: "With “Try again”",
        description: "The error boundary's retry, then the home page.",
        render: (ctx) => error(ctx, "template-error-default", true),
      },
      {
        id: "no-retry",
        label: "Without “Try again”",
        description: "Where nothing can be retried, the home page is the primary button.",
        render: (ctx) => error(ctx, "template-error-no-retry", false),
      },
    ],
    statesLayout: "stack",
  },
  "templates/product-detail": {
    summary:
      "The product page: the breadcrumbs, the gallery beside the buy box from `md`, the information, the reviews and the related products. In a shop the buy box and the gallery follow `?variant=` through islands; the server draws this, the default choice.",
    a11y: [
      pageNote,
      "The product's name is the page's one `<h1>`, in the buy box; every section under it has an `<h2>`. The buy box's rating links to the reviews, and the sticky bar's button submits the buy box's form, so both add the same choice.",
      "One column below `md`, in reading order: the pictures, the buy box, the information, the reviews, the related products. From `md` the buy box sticks under the header while the pictures scroll, and its order in the page is unchanged.",
    ],
    live: (ctx) =>
      page(
        ctx,
        "template-product-detail",
        productDetail(ctx, "template-product-detail", "default"),
      ),
    states: [
      {
        id: "default",
        label: "Nothing chosen",
        description: "What the server renders: the buy box asks for a colour and a size.",
        render: (ctx) => productDetail(ctx, "template-product-detail-default", "default"),
      },
      {
        id: "chosen",
        label: "A variant chosen",
        description:
          "`?variant=` named a colour and a size: its picture first, its price, “Add to cart”.",
        render: (ctx) => productDetail(ctx, "template-product-detail-chosen", "chosen"),
      },
      {
        id: "long",
        label: "Long name",
        description: "The longest name the copy allows wraps in the breadcrumbs and the title.",
        render: (ctx) => productDetail(ctx, "template-product-detail-long", "long"),
      },
      {
        id: "no-related",
        label: "No related products",
        description: "A product alone in its category: no carousel.",
        render: (ctx) => productDetail(ctx, "template-product-detail-no-related", "no-related"),
      },
      {
        id: "rich",
        label: "The shop's description",
        description:
          "An editor's rich description replaces Medusa's plain one (T69): a heading under the section's, a list, a strong word, in the editor's text's look.",
        render: (ctx) => productDetail(ctx, "template-product-detail-rich", "rich"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/product-detail-thumbnails-below": productDetailStory(
    "thumbnails-below",
    "The product page with the main picture over a row of its thumbnails, the gallery and the buy box in two equal columns from `md`, the buy box sticking under the header while the page scrolls.",
    "The thumbnails are buttons that move the gallery, each named by its picture; below `md` they are not drawn (the carousel's own buttons and swipe move it), so a phone's reader meets the pictures once.",
  ),
  "templates/product-detail-grid": productDetailStory(
    "grid",
    "The product page with every picture in a two-column grid from `md`, which scrolls past the buy box sticking beside it; below `md` the gallery's carousel.",
    "From `md` the pictures are plain images in a list, each with its own alternative text, and the carousel is not drawn; below `md` the list is not drawn. A reader meets one set at every width.",
  ),
  "templates/product-detail-stacked": productDetailStory(
    "stacked",
    "The product page with the pictures one under another in a wide column from `md`, the buy box sticking beside them; below `md` the gallery's carousel.",
    "From `md` the pictures are plain images in a list, each with its own alternative text, and the carousel is not drawn; below `md` the list is not drawn. A reader meets one set at every width.",
  ),
  "templates/product-detail-wide": productDetailStory(
    "wide",
    "The product page with a band of every picture across its width first (from `md`), then the buy box sticking beside the product's information, then the reviews and the related products.",
    "The buy box comes before the information in the page's order, so the `<h1>` is read before the sections it heads; one column below `md`, the gallery's carousel first.",
  ),
  "templates/product-detail-centered": productDetailStory(
    "centered",
    "The product page for a product with one picture: the picture in a narrow column centred on the page, the buy box under it in the same column, then the information and the reviews.",
    "One column at every width, in reading order. A product with several pictures shows them through the gallery's carousel and its thumbnails under it.",
  ),
  "templates/product-listing": {
    summary:
      "A listing page (a category, a collection, every product): the breadcrumbs, its name, the filters beside the products from `lg` (a drawer below it), the toolbar with the count and the sort, the grid and the pages, which are paths (`/page/2`). In a shop the listing island draws the results again for a URL with filters (D59); the server draws this, the first page.",
    a11y: [
      pageNote,
      "The page's name is its one `<h1>`; the filters' heading and the cards' titles are `<h2>`s. The filters are one GET form named by its heading, applied with one button, so ticking a box never reloads the page under the hand (WCAG 3.2.2).",
      "The pages and the chosen filters are links (`<a href>`), so a crawler and a visitor without JavaScript reach every page. Without JavaScript the filter and sort forms land on the search page, which applies them on the server.",
    ],
    live: (ctx) =>
      page(
        ctx,
        "template-product-listing",
        productListing(ctx, "template-product-listing", "default"),
      ),
    states: [
      {
        id: "default",
        label: "Filters chosen",
        description: "The first of two pages, two filters chosen, newest first.",
        render: (ctx) => productListing(ctx, "template-product-listing-default", "default"),
      },
      {
        id: "no-filters",
        label: "Nothing to filter",
        description:
          "No product has anything to filter by: no sidebar, and the grid takes the width.",
        render: (ctx) => productListing(ctx, "template-product-listing-no-filters", "no-filters"),
      },
      {
        id: "empty",
        label: "No products",
        description: "A category with no products yet: the empty state, and no pages.",
        render: (ctx) => productListing(ctx, "template-product-listing-empty", "empty"),
      },
      {
        id: "content",
        label: "A banner and an introduction",
        description:
          "The category's own content (T69): an editor's banner under the title (16:9 on a phone, 3:1 from `md`) and a few lines of introduction.",
        render: (ctx) => productListing(ctx, "template-product-listing-content", "content"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/product-listing-top-bar": listingLayoutStory(
    "top-bar",
    "The listing page with each filter group a button in a bar above the products from `lg`, opening its values in a popover under it, and the chosen filters as chips under the bar; below `lg` the drawer, as the default layout.",
    "Each group's button opens HTML's own popover (no script): the browser exposes the button as expanded, Tab moves from the button into its values, and Escape or a click outside closes it. Each popover has its own “Apply filters”. Where the browser has no anchor positioning the popover opens in the middle of the window.",
  ),
  "templates/product-listing-drawer": listingLayoutStory(
    "drawer",
    "The listing page with no sidebar: the grid takes the page and “Filters” opens the drawer at every width, the chosen filters as chips above the grid.",
    "The drawer is the same sheet as the default layout's below `lg` (focus trapped, Escape closes). Without JavaScript the sheet cannot open, so the same form is drawn in the page instead (`<noscript>`).",
  ),
  "templates/product-listing-accordion": listingLayoutStory(
    "accordion",
    "The listing page with the sidebar from `lg`, every group closed but the first (and any with a choice in it), and the chosen filters as chips above the grid at every width.",
    "The groups are native disclosures (`<details>`), so they open with the keyboard and without JavaScript, and a closed group's choices are still sent with the form.",
  ),
  "templates/product-listing-chips": listingLayoutStory(
    "chips",
    "The listing page for a shop with few filters: each group's values as toggles in a row above the grid at every width, the price range and the on/off filters as their own fields, then “Apply filters”.",
    "Each toggle is a native checkbox in a 44 px pill, named and valued as the sidebar's; a group is a fieldset named by its legend, and a chosen toggle is filled, not told apart by colour alone (its count stays beside it).",
  ),
  "templates/product-listing-rail": listingLayoutStory(
    "rail",
    "The listing page with a narrow rail of the groups' buttons that stays beside the products from `lg`, each opening its values in a popover beside it; below `lg` the drawer.",
    "The rail's buttons open HTML's own popovers, as the top bar's do: expanded state, Tab into the values, Escape or a click outside to close, and its own “Apply filters” in each.",
  ),
  "templates/product-listing-inline": listingLayoutStory(
    "inline",
    "The listing page with the filters as one panel above the grid, its groups in columns, opened and closed as one (“Filters”, and how many are chosen), then the chosen filters as chips.",
    "The panel is a native disclosure (`<details>`) named “Filters” with the count of chosen filters read after it; inside it every group has its visible name and the form has “Clear all” and “Apply filters”.",
  ),
  "templates/home": {
    summary:
      "The home page: the hero (a line, the way into the shop and a picture), the top-level categories as tiles, the newest products as a carousel and a link to every product. The hero's words are the shop's; the rest is read from Medusa. A published CMS homepage replaces this template (T65).",
    a11y: [
      pageNote,
      "The hero's title is the page's one `<h1>`; the categories and the new arrivals each have an `<h2>` that names their section. A category tile is one link, its name and picture together; the picture is decoration (`alt=\"\"`), so the link's name is the category's.",
      "The hero's picture is preloaded (it is the first screen's largest). Below `md` the hero is one column, the words before the picture.",
    ],
    live: (ctx) => page(ctx, "template-home", home(ctx, "template-home", "default")),
    states: [
      {
        id: "default",
        label: "Default",
        description: "The hero, the categories, the new arrivals and the link to every product.",
        render: (ctx) => home(ctx, "template-home-default", "default"),
      },
      {
        id: "bare",
        label: "An empty shop",
        description:
          "No categories and no products yet: the hero and the link to every product only.",
        render: (ctx) => home(ctx, "template-home-bare", "bare"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/search-results": {
    summary:
      "The search page: the search field with the query, a heading that says what was searched, then the same results as a listing's, every filter and sort read on the server (it is dynamic). A listing's filter form lands here without JavaScript (D59).",
    a11y: [
      pageNote,
      "The search field is a `search` landmark with a GET form of its own, so a new query starts without the last one's filters. The heading says what was searched; the results are a listing's, with the same headings and forms.",
    ],
    live: (ctx) =>
      page(ctx, "template-search-results", searchResults(ctx, "template-search-results", false)),
    states: [
      {
        id: "default",
        label: "Results",
        description: "The query's results, by relevance.",
        render: (ctx) => searchResults(ctx, "template-search-results-default", false),
      },
      {
        id: "empty",
        label: "No results",
        description: "A query that finds nothing: the empty state, no filters and no pages.",
        render: (ctx) => searchResults(ctx, "template-search-results-empty", true),
      },
    ],
    statesLayout: "stack",
  },
  "templates/cart": {
    summary:
      "The cart page: the lines with their quantity and remove forms, the promotion codes, the subtotal, the discount and the total, and the way to the checkout. An empty cart is the way back to the shop.",
    a11y: [
      pageNote,
      "Every change is a plain form that posts without JavaScript (the shop's server actions redirect back to the page). A line's controls are named for the line with its options. The summary is a section named by its `<h2>`; its rows are one `<dl>`.",
      "An action's failure is said at the top in an alert, and a promotion code's beside its field.",
    ],
    live: (ctx) => page(ctx, "template-cart", cart(ctx, "template-cart", "full")),
    states: [
      {
        id: "default",
        label: "A cart",
        description: "Three lines with a promotion code applied.",
        render: (ctx) => cart(ctx, "template-cart-default", "full"),
      },
      {
        id: "empty",
        label: "Empty",
        description: "No line: the empty state and the way back to the shop.",
        render: (ctx) => cart(ctx, "template-cart-empty", "empty"),
      },
      {
        id: "error",
        label: "After a failed change",
        description: "Medusa refused a change, and a code that does not exist was typed.",
        render: (ctx) => cart(ctx, "template-cart-error", "error"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/cart-table": cartLayoutStory(
    "table",
    "The cart page with its lines as a table from 768 px: the product, the price of one, the quantity and the line's total, one column header each, and the summary under the table at the end. On a phone the lines are the default layout's list.",
    "From 768 px the lines are one `<table>` with a hidden caption and a column header for each part; each row's product name is its `<h2>`, and its quantity and remove forms are named for the line with its options. Below 768 px the list stands in, and the table is not drawn there (`display: none`), so a reader meets one of them.",
  ),
  "templates/cart-sticky-summary": cartLayoutStory(
    "sticky-summary",
    "The cart page with the summary beside the lines from 768 px, sticking while they scroll, and opening with the bar to free shipping.",
    "The summary keeps its place in the reading order, after the lines; it sticks below where a sticky header ends and scrolls inside itself when it is taller than the window, so nothing in it is out of reach.",
  ),
  "templates/cart-focused": cartLayoutStory(
    "focused",
    "The cart page in one narrow column: the lines, then the summary with the way to the checkout full width, and that way at the top too when the cart has more than three lines.",
    "A long cart has two links to the checkout, named alike because they go to the same page; the first comes right after the heading, so a shopper ready to pay reaches it first.",
  ),
  "templates/checkout": {
    summary:
      "The checkout: CheckoutSteps with the order summary, and the current step as its own page and form: contact and address, delivery and payment (Pay later in M3), and the review that places the order.",
    a11y: [
      pageNote,
      "“Checkout” is the page's `<h1>` and the step's name its `<h2>`; the stepper marks the current step. Every step posts without JavaScript.",
      "The email field belongs to the address's form by its id, and the delivery options to the payment's, so each step sends one form. An error is text beside its field, and a step's failure an alert at the top.",
      "In the review each part's “Edit” link is named for its part (“Edit: Contact”), the visible word first.",
    ],
    live: (ctx) => page(ctx, "template-checkout", checkout(ctx, "template-checkout", "contact")),
    states: [
      {
        id: "contact",
        label: "Contact and address",
        description: "The email and the shipping address, typed.",
        render: (ctx) => checkout(ctx, "template-checkout-contact", "contact"),
      },
      {
        id: "contact-errors",
        label: "Contact with errors",
        description:
          "No email, and the address's first line missing, as the action hands them back.",
        render: (ctx) =>
          checkout(ctx, "template-checkout-contact-errors", "contact", {
            email: "required",
            address: { address1: "required" },
          }),
      },
      {
        id: "delivery",
        label: "Delivery and payment",
        description: "Every shipping option (one not available) and the system payment.",
        render: (ctx) => checkout(ctx, "template-checkout-delivery", "delivery"),
      },
      {
        id: "review",
        label: "Review",
        description: "What will be ordered, each part with its way back, and “Place order”.",
        render: (ctx) => checkout(ctx, "template-checkout-review", "review"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/checkout-one-page": checkoutLayoutStory(
    "one-page",
    "The checkout's three steps on one page: the steps done summed up, each with “Edit”, the current one open with its form, the steps to come closed. Each step is still its own form, and its action comes back to the page at the next step.",
    [
      'Each step is a section named by its `<h2>`, in an ordered list; the current one is marked `aria-current="step"`. A step\'s section can take focus (`tabindex="-1"`), and a step\'s action lands on its anchor, so focus goes to the step the shopper is on, with scripts and without.',
      "A finished step's “Edit” is named for its step (“Edit: Contact and address”), the visible word first, and opens that step again.",
    ],
    [
      {
        id: "contact-errors",
        label: "Contact with errors",
        description: "No email, and the address's first line missing, in the open step.",
        render: (ctx) =>
          checkout(
            ctx,
            "template-checkout-one-page-contact-errors",
            "contact",
            { email: "required", address: { address1: "required" } },
            "one-page",
          ),
      },
    ],
  ),
  "templates/checkout-summary-first": checkoutLayoutStory(
    "summary-first",
    "The checkout with the order summary first: at the top on a phone, its lines behind the toggle and the total always shown, and the first column from 1024 px, beside the steps.",
    [
      "The summary comes before the page's heading in the reading order as it does on screen; its heading is an `<h2>`, and the toggle of its lines (below 1024 px) says whether they are shown.",
    ],
  ),
  "templates/checkout-focused": checkoutLayoutStory(
    "focused",
    "The checkout in one narrow column with no aside: the order summary is a bar at the top with the count and the total, which opens to the lines and the rows.",
    [
      "The bar is a native disclosure (`<details>`): its 44 px row says “Show order summary” or “Hide order summary”, the count and the total, and it opens and closes without JavaScript.",
    ],
  ),
  "templates/checkout-express-rail": checkoutLayoutStory(
    "express-rail",
    "The checkout with a rail for express payment buttons above the first step. In the shop Stripe's Express Checkout Element fills it (M6, T102) once it has a wallet to show; without Stripe, or with no wallet on the device, the shop draws the default layout. Here the rail holds the design system's buttons.",
    [
      "The rail is a section named by its heading (“Express checkout”); each button is named by its mark's label, and “Or continue below” leads to the steps.",
      "With no button to show (no Stripe, or no wallet on the device) the rail is not drawn at all, so nothing empty is read out.",
    ],
  ),
  "templates/order-confirmation": {
    summary:
      "The receipt: the thanks, the order's number, date and e-mail, where it goes, how it is delivered and paid, the summary with its lines open, its history, and the way back to the shop.",
    a11y: [
      pageNote,
      "The thanks is the page's `<h1>`; each part has an `<h2>`. The dates are in the market's time zone, so an order placed after midnight in Cyprus shows that day.",
    ],
    live: (ctx) =>
      page(
        ctx,
        "template-order-confirmation",
        orderConfirmation(ctx, "template-order-confirmation"),
      ),
    states: [
      {
        id: "default",
        label: "Placed",
        description: "The order placed and paid.",
        render: (ctx) => orderConfirmation(ctx, "template-order-confirmation-default"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/order-confirmation-statement": receiptLayoutStory(
    "statement",
    "The receipt as a document: the lines as a table (the product, the quantity, the price of one where there is room, the line's total), the totals in a column at its end, then where it goes, how and how it is paid. It prints with no header, footer or navigation.",
    [
      "The lines are one `<table>` with a caption and a column header for each part; each row's product is its row header. The price of one is not drawn in a narrow column (`display: none`), so a reader meets the columns that are shown.",
      "On paper the shop's header, footer and every navigation are left out, and so is the way back to the shop.",
    ],
  ),
  "templates/order-confirmation-timeline-first": receiptLayoutStory(
    "timeline-first",
    "The receipt with where the order is first: the thanks, the order's history in a card, then where it goes, how and how it is paid, the summary with its lines open, and the way back.",
    [
      'The history is an ordered list with the latest event marked `aria-current="step"`; it comes right after the heading, so it is the first thing read.',
    ],
  ),
  "templates/order-confirmation-split": receiptLayoutStory(
    "split",
    "The receipt in two columns from a wide container: the lines and the totals at the start, and beside them where it goes, how, how it is paid and its history.",
    [
      "The summary comes before the details in the reading order, as it does on screen; below the wide container they stack in that order.",
    ],
  ),
  "templates/order-confirmation-compact": receiptLayoutStory(
    "compact",
    "The receipt as one card: the thanks, the total and the delivery, and “Order details”, which opens to the lines, the address, the payment and the history.",
    [
      "“Order details” is a native disclosure (`<details>`) with a 44 px row: it opens and closes without JavaScript, and the summary's lines inside it are shown with no toggle of their own.",
    ],
  ),
  "templates/order-confirmation-next-steps": receiptLayoutStory(
    "next-steps",
    "The receipt with what happens next as three cards (the e-mail on its way, the order being prepared, and an account to create for a guest or the order in the account for its owner), then the details beside the summary.",
    [
      "The cards are an ordered list under “What happens next”, an `<h2>`; each card's heading is an `<h3>`, and its icon is decoration. The account card's link says where it goes (“Create an account”).",
      "On the account's order screen the cards are part of the thanks and are left out with it.",
    ],
  ),
  "templates/auth": {
    summary:
      "Signing in and up (D64): sign in, create an account, the e-mail to verify before the account exists, the password reset asked for and chosen, and a link that no longer works. One narrow column, one form per page.",
    a11y: [
      pageNote,
      formsNote,
      "The fields carry `autocomplete` (`username`, `current-password`, `new-password`, `given-name`), so a password manager fills them; the new password's rule is its hint.",
      "The reset answer says the same whether or not an account uses the address.",
    ],
    live: (ctx) => page(ctx, "template-auth", auth(ctx, "template-auth", "login")),
    states: [
      {
        id: "login",
        label: "Sign in",
        description: "After a wrong password: the form's alert.",
        render: (ctx) => auth(ctx, "template-auth-login", "login", { form: "credentials" }),
      },
      {
        id: "too-many",
        label: "Too many attempts",
        description:
          "M7 D142: over the sign-in's rate limit; the alert says how many minutes to wait, in the market's language.",
        render: (ctx) =>
          auth(ctx, "template-auth-too-many", "login", { form: "too-many", retryAfter: 900 }),
      },
      {
        id: "verified",
        label: "Verified",
        description: "Back from the e-mail's link: the address filled in and “verified, sign in”.",
        render: (ctx) => auth(ctx, "template-auth-verified", "verified"),
      },
      {
        id: "register",
        label: "Register",
        description: "No e-mail and a short password, as the action hands them back.",
        render: (ctx) =>
          auth(ctx, "template-auth-register", "register", {
            fields: { email: "required", password: "short" },
          }),
      },
      {
        id: "check-email",
        label: "Check your email",
        description: "The verification link sent, a new one in a while.",
        render: (ctx) => auth(ctx, "template-auth-check-email", "checkEmail"),
      },
      {
        id: "reset",
        label: "New password",
        description: "The reset link's page.",
        render: (ctx) => auth(ctx, "template-auth-reset", "reset"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/account": {
    summary:
      "The account: AccountNav beside the screen. The overview, the orders and one order, the address book and an address, the payment methods with “Add a payment method” and the remove question without scripts (M6), the returns and the profile.",
    a11y: [
      pageNote,
      formsNote,
      "AccountNav marks the page the customer is on (`aria-current`); “Sign out” is a form's button, never a link a prefetch could follow.",
      "The dates are in the market's time zone.",
    ],
    live: (ctx) => page(ctx, "template-account", account(ctx, "template-account", "overview")),
    states: [
      {
        id: "overview",
        label: "Overview",
        description: "The greeting, the two orders and the ways on.",
        render: (ctx) => account(ctx, "template-account-overview", "overview"),
      },
      {
        id: "order",
        label: "An order",
        description: "The placed order: where it goes, its history and its summary.",
        render: (ctx) => account(ctx, "template-account-order", "order"),
      },
      {
        id: "wishlist",
        label: "Wishlist",
        description: "M8 T126: the customer's saved wishlist rendered inside the account frame.",
        render: (ctx) => account(ctx, "template-account-wishlist", "wishlist"),
      },
      {
        id: "addresses",
        label: "Addresses",
        description: "The address book.",
        render: (ctx) => account(ctx, "template-account-addresses", "addresses"),
      },
      {
        id: "address",
        label: "An address",
        description: "An address to change, with the default checkbox.",
        render: (ctx) => account(ctx, "template-account-address", "address"),
      },
      {
        id: "payment-methods",
        label: "Payment methods",
        description:
          "M6 D119: two saved cards and a Revolut Pay account, just after a removal, with “Add a payment method”.",
        render: (ctx) => account(ctx, "template-account-payment-methods", "paymentMethodsSaved"),
      },
      {
        id: "payment-method-new",
        label: "Add a payment method",
        description:
          "Stripe's Payment Element in setup mode goes in the box; without scripts (and here) the box says adding needs JavaScript.",
        render: (ctx) => account(ctx, "template-account-payment-method-new", "paymentMethodNew"),
      },
      {
        id: "payment-method-remove",
        label: "Remove, without scripts",
        description:
          "Where the remove button's dialog cannot open, the button leads here: the same question, and a form that posts the same.",
        render: (ctx) =>
          account(ctx, "template-account-payment-method-remove", "paymentMethodRemove"),
      },
      {
        id: "return",
        label: "A return",
        description: "The delivered order's return form, filled in.",
        render: (ctx) => account(ctx, "template-account-return", "return"),
      },
      {
        id: "profile",
        label: "Profile",
        description: "The name and phone, the e-mail shown.",
        render: (ctx) =>
          account(ctx, "template-account-profile", "profile", {
            profile: { firstName: "required" },
          }),
      },
    ],
    statesLayout: "stack",
  },
  "templates/order-lookup": {
    summary:
      "The claim of a guest order: the receipt's number and the e-mail, for a signed-in customer; the sign-in for a visitor; the e-mail link's page that accepts or declines.",
    a11y: [
      pageNote,
      formsNote,
      "The claim's answer never says whether the details matched an order. Accept and decline are two buttons of one form, so a visit alone changes nothing.",
    ],
    live: (ctx) =>
      page(ctx, "template-order-lookup", orderLookup(ctx, "template-order-lookup", "lookup")),
    states: [
      {
        id: "sent",
        label: "Claim sent",
        description: "The details typed, and the status that the link went out.",
        render: (ctx) => orderLookup(ctx, "template-order-lookup-sent", "sent"),
      },
      {
        id: "sign-in",
        label: "Not signed in",
        description: "Claiming needs an account.",
        render: (ctx) => orderLookup(ctx, "template-order-lookup-sign-in", "signIn"),
      },
      {
        id: "transfer",
        label: "The e-mail's link",
        description: "Accept or decline.",
        render: (ctx) => orderLookup(ctx, "template-order-lookup-transfer", "transfer"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/cms-page": {
    summary:
      "A CMS page (an editor's, at its path under the market): the breadcrumbs of a page with parents, the title, then the page's blocks, each drawn by its section. The homepage is one when the site settings name it.",
    a11y: [
      pageNote,
      "The title is the page's one `<h1>`, and every block's heading an `<h2>`; a page that opens with a hero gives the hero the `<h1>` instead and draws no title, so there is still one.",
      'The breadcrumbs are a `navigation` landmark named by the catalog, Home first and the page itself last as text (`aria-current="page"`); a top-level page has none.',
    ],
    live: (ctx) => page(ctx, "template-cms-page", cmsPage(ctx, "template-cms-page", "nested")),
    states: [
      {
        id: "nested",
        label: "Under a parent",
        description: "The breadcrumbs, the title, a rich text and a media with text.",
        render: (ctx) => cmsPage(ctx, "template-cms-page-nested", "nested"),
      },
      {
        id: "top-level",
        label: "Top level",
        description: "A page with no parent: no breadcrumbs.",
        render: (ctx) => cmsPage(ctx, "template-cms-page-top-level", "top-level"),
      },
      {
        id: "hero",
        label: "Opening with a hero",
        description: "The hero's title is the page's heading; the page's own is not drawn.",
        render: (ctx) => cmsPage(ctx, "template-cms-page-hero", "hero"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/journal": {
    summary:
      "The journal: the shop's posts, newest first, a page at a time, each a card with its picture, its title, its date and author and its summary; later pages are addresses (`/journal/page/2`).",
    a11y: [
      pageNote,
      "The journal's name is the page's one `<h1>` and each post's title an `<h2>`, the card's only link; the picture beside it is decoration.",
      "Each date is a `<time>` with the instant, written in the market's time zone and language.",
      "The pager is a `navigation` landmark of links (SPEC §8.4), the current page marked `aria-current`.",
    ],
    live: (ctx) => page(ctx, "template-journal", journal(ctx, "template-journal", "first")),
    states: [
      {
        id: "first",
        label: "First page",
        description: "Four posts, the last without a picture, and the pager to page 2.",
        render: (ctx) => journal(ctx, "template-journal-first", "first"),
      },
      {
        id: "second",
        label: "A later page",
        description: "Page 2 of 2, by its path: two posts and the pager back.",
        render: (ctx) => journal(ctx, "template-journal-second", "second"),
      },
      {
        id: "empty",
        label: "No post yet",
        description: "What the journal says before the first post, with the way to the shop.",
        render: (ctx) => journal(ctx, "template-journal-empty", "empty"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/post": {
    summary:
      "A post of the journal: the breadcrumbs to the journal, the title, the date and the author, the summary as the lead, the hero picture and the editor's text in a reading column.",
    a11y: [
      pageNote,
      "The post is an `<article>`; its title is the page's one `<h1>` and the editor's headings start at h2.",
      "The date is a `<time>` with the instant, in the market's time zone; the hero picture has the editor's alternative text.",
      'The breadcrumbs are a `navigation` landmark: Home, the journal, and the post itself as text (`aria-current="page"`).',
    ],
    live: (ctx) => page(ctx, "template-post", post(ctx, "template-post", "page")),
    states: [
      {
        id: "post",
        label: "A post",
        description: "The picture, the lead and three paragraphs.",
        render: (ctx) => post(ctx, "template-post-post", "page"),
      },
      {
        id: "long",
        label: "Long title, no picture",
        description: "A title that wraps over several lines; no picture and no lead.",
        render: (ctx) => post(ctx, "template-post-long", "long"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/compare": {
    summary:
      "The shopper's comparison page (`/compare`): compares two to four selected products across price, availability, options, and configured metadata rows, with per-column add-to-cart or choose-options actions, JS-free remove links, and an empty state below two items.",
    a11y: [
      pageNote,
      'One `<h1>` heading above a `<table data-slot="comparison-table">` inside a keyboard-focusable horizontal scroll container (`tabIndex={0}`).',
      'Column headers identify each product; row headers use `<th scope="row">` so screen readers pair attribute labels with each product cell.',
      "Add to cart, Choose options, and Remove controls append the product's title in visually hidden text so buttons and links across columns are unambiguous.",
    ],
    live: (ctx) => page(ctx, "template-compare", compare(ctx, "template-compare", "filled")),
    states: [
      {
        id: "filled",
        label: "Three products",
        description:
          "Single-variant in stock (server add-to-cart form), multi-variant in stock (Choose options link), and sold out, plus option and metadata rows.",
        render: (ctx) => compare(ctx, "template-compare-filled", "filled"),
      },
      {
        id: "empty",
        label: "Fewer than two",
        description: "Empty state with a link back to the store when 0 or 1 items remain.",
        render: (ctx) => compare(ctx, "template-compare-empty", "empty"),
      },
    ],
    statesLayout: "stack",
  },
  "templates/write-review": {
    summary:
      "The customer review page (`/products/[handle]/review`): product header and five screens in D162 priority order (signed-out, own review with moderation status & delete, not-bought with order lookup, form, and thanks).",
    a11y: [
      pageNote,
      "One `<h1>` heading above the current screen's action or form.",
      "Every screen works without JavaScript via links and plain `<form>` actions.",
    ],
    live: (ctx) => {
      const productPage = commerceFixtures[ctx.locale].productPage;
      const product = {
        id: productPage.buyBox.empty.product.id,
        title: productPage.buyBox.empty.product.title,
        handle: "demo-heritage-hoodie",
        href: "/us/products/demo-heritage-hoodie",
        image: productPage.gallery.all.media[0],
      };
      return page(
        ctx,
        "template-write-review",
        <WriteReviewTemplate
          product={product}
          screen={{ kind: "form", policy: { href: "/us/how-we-check-reviews" } }}
          copy={writeReviewCopy(catalogs[ctx.locale])}
          locale={lang(ctx)}
          action="/us/products/demo-heritage-hoodie/review"
          prefetch={false}
          as="div"
          mainId="template-write-review"
          fieldIdPrefix="template-write-review-live"
        />,
      );
    },
    states: [
      {
        id: "signed-out",
        label: "Signed out",
        description: "Prompts the visitor to sign in and return to the review page.",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{
                kind: "signed-out",
                loginHref: "/us/login?next=%2Fus%2Fproducts%2Fdemo-heritage-hoodie%2Freview",
              }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              prefetch={false}
              as="div"
              mainId="template-write-review-signed-out"
            />
          );
        },
      },
      {
        id: "not-bought",
        label: "Not bought",
        description: "Explains buyers-only policy with links to orders and guest order lookup.",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{
                kind: "not-bought",
                ordersHref: "/us/account/orders",
                lookupHref: "/us/order/lookup",
              }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              prefetch={false}
              as="div"
              mainId="template-write-review-not-bought"
            />
          );
        },
      },
      {
        id: "form",
        label: "Form",
        description: "The review form with rating, optional title, body, and D160 policy notice.",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{ kind: "form", policy: { href: "/us/how-we-check-reviews" } }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              action="/us/products/demo-heritage-hoodie/review"
              prefetch={false}
              as="div"
              mainId="template-write-review-form"
              fieldIdPrefix="template-write-review-form"
            />
          );
        },
      },
      {
        id: "own-pending",
        label: "Own review (pending)",
        description: "Displays the reviewer's pending review with delete button (no edit).",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          const sample = productPage.reviews.first.reviews[0]!;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{ kind: "own-review", review: { ...sample, status: "pending" } }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              deleteAction="/us/products/demo-heritage-hoodie/review"
              prefetch={false}
              as="div"
              mainId="template-write-review-own-pending"
            />
          );
        },
      },
      {
        id: "own-approved",
        label: "Own review (approved)",
        description: "Displays the reviewer's published review with delete button.",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          const sample = productPage.reviews.first.reviews[0]!;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{ kind: "own-review", review: { ...sample, status: "approved" } }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              deleteAction="/us/products/demo-heritage-hoodie/review"
              prefetch={false}
              as="div"
              mainId="template-write-review-own-approved"
            />
          );
        },
      },
      {
        id: "thanks",
        label: "Thanks",
        description: "Confirmation shown after submitting a review awaiting moderation.",
        render: (ctx) => {
          const productPage = commerceFixtures[ctx.locale].productPage;
          return (
            <WriteReviewTemplate
              product={{
                id: productPage.buyBox.empty.product.id,
                title: productPage.buyBox.empty.product.title,
                handle: "demo-heritage-hoodie",
                href: "/us/products/demo-heritage-hoodie",
                image: productPage.gallery.all.media[0],
              }}
              screen={{ kind: "thanks" }}
              copy={writeReviewCopy(catalogs[ctx.locale])}
              locale={lang(ctx)}
              prefetch={false}
              as="div"
              mainId="template-write-review-thanks"
            />
          );
        },
      },
    ],
    statesLayout: "stack",
  },
  "templates/wishlist": wishlistStoryEntry(
    "grid",
    "The wishlist page (`/wishlist`) in its `grid` layout: saved cards with live price, stock, add-to-cart or choose-options, remove forms, unavailable state, empty state, and guest no-JS notice.",
  ),
  "templates/wishlist-list": wishlistStoryEntry(
    "list",
    "The wishlist page (`/wishlist`) in its `list` layout: horizontal rows with thumbnail, chosen variant, live price, stock, and plain form actions.",
  ),
} satisfies Partial<Record<EntryId, DsStory>>;
