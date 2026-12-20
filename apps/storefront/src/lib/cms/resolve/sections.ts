import { formatMessage } from "@shopblok/i18n";
import type { SectionsDocument } from "../catalog-sections";
import {
  FaqSection,
  FormBlockSection,
  LogoCloudSection,
  MediaWithTextSection,
  NewsletterSection,
  RichTextSection,
  SpacerSection,
  TestimonialsSection,
  UspBarSection,
  VideoSection,
  type VideoSource,
} from "@shopblok/registry/contracts";
import { unstable_rethrow } from "next/navigation";
import type { Media, Page } from "../../../payload-types";
import { languageLabel } from "../../../payload/locales";
import type { Market, MarketMap } from "../../markets/types";
import type { FeaturedReviewsFilter, PublicReviewDto } from "../../medusa/reviews";
import { formFields, type StoredFormField } from "../../forms/fields";
import type { InternalPaths, LinkValue } from "../link";
import { mediaImage, mediaSrc, type ReviewsPolicyLink } from "../shell";
import { parseVideoUrl } from "../video";
import {
  COMMERCE_BLOCKS,
  resolveCommerceBlock,
  type CommerceBlockType,
  type CommerceContext,
  type ResolvedCommerceBlock,
} from "./commerce";
import { resolveEditorialList, type PostsContext, type ResolvedEditorialList } from "./editorial";
import { newsletterTarget, populatedForm } from "./forms";
import { liveMedusaId } from "./products";
import { paragraphs, parsed, sectionLink, settingsOf, storedVariant, text } from "./shared";

export { paragraphs, sectionLink };

// SPEC §7.5's resolution rule for the content blocks (D70, T63): a block of `pages.layout`, as
// Payload stores it (references, uploads at depth 1), becomes its section's view model for the
// market: links to the market's URLs, uploads to images and files, and the rest as written. Each
// view model is parsed with its contract (D41), so a block an editor left half-done (a logo without
// its picture, a video whose address is not YouTube's or Vimeo's) is left out of the page, not
// drawn broken; a link that cannot be resolved is left out of its block. The rich text stays
// Lexical's: `RenderBlocks` renders it, with this module's link rule.

/** A block of a page's layout. */
export type LayoutBlock = NonNullable<Page["layout"]>[number];
/** A block's Lexical state, as Payload stores it. */
export type LexicalState = NonNullable<Extract<LayoutBlock, { blockType: "richText" }>["content"]>;

/** M8 D163: featured review reads and copy for `testimonials` (`source: "reviews"`). */
export type ReviewsContext = {
  featured: (filter: FeaturedReviewsFilter) => Promise<PublicReviewDto[]>;
  productTitles: (ids: readonly string[]) => Promise<Record<string, string>>;
  words: {
    verifiedRole: string;
    verifiedFallback: string;
    policyNotice: string;
    policyLink: string;
  };
  policy?: ReviewsPolicyLink;
};

/** What the links and the uploads resolve against. */
export type ResolveContext = {
  market: Market;
  map: MarketMap;
  /** The internal paths; `CMS_PATHS` unless the page has the category tree (`shellPaths`). */
  paths?: InternalPaths;
  /**
   * The market's catalog, for the commerce blocks (T64); without it they are left out (a page
   * read where Medusa is not, such as a build without it).
   */
  commerce?: CommerceContext;
  /**
   * The journal's reads, for the `editorialList` blocks (T66); without them those blocks are left
   * out (a read with no page around it, such as a test page's).
   */
  posts?: PostsContext;
  /** M8 D163: featured review reads for `testimonials` (`source: "reviews"`), when `features.reviews` is on. */
  reviews?: ReviewsContext;
  /**
   * The published document that holds the blocks (T81): a page by its id, or (T87, D104) a synced
   * document's own sections by its handle, or the `templates` global's default sections by their
   * page. The `tabs` product collection's other tabs are fetched from `/next/block-tab`, which
   * reads this document's published version; without it (Draft Mode, a read with no document)
   * their products come with the page instead.
   */
  document?: SectionsDocument;
  /** Screen-reader label appended to `target="_blank"` links in CMS rich text (`atoms.link.newTab`). */
  newTabLabel?: string;
};

/** A block resolved for its section; `key` is the block's id, for React's list. */
export type ResolvedBlock =
  | ({ key: string } & (
      | { blockType: "richText"; section: RichTextSection; content: LexicalState }
      | { blockType: "mediaWithText"; section: MediaWithTextSection; content: LexicalState | null }
      | { blockType: "uspBar"; section: UspBarSection }
      | { blockType: "logoCloud"; section: LogoCloudSection }
      | { blockType: "faq"; section: FaqSection }
      | { blockType: "testimonials"; section: TestimonialsSection }
      | { blockType: "video"; section: VideoSection }
      | { blockType: "spacer"; section: SpacerSection }
      | {
          blockType: "newsletter";
          section: NewsletterSection;
          form: { id: string; fieldName: string };
        }
      | {
          blockType: "formBlock";
          section: FormBlockSection;
          /** The editor's text between fields, by the `message` field's id. */
          messages: Record<string, LexicalState>;
          /** The form's confirmation, or `null` for the catalog's thank-you. */
          confirmation: LexicalState | null;
        }
    ))
  | ResolvedCommerceBlock
  | ResolvedEditorialList;

const mediaOf = (value: unknown): Media | undefined =>
  value !== null && typeof value === "object" ? (value as Media) : undefined;

/** An uploaded file's URL, when it is of one of `types`. */
function fileOf(
  value: unknown,
  types: readonly string[],
): { url: string; type: string } | undefined {
  const media = mediaOf(value);
  const url = text(media?.url);
  const type = media?.mimeType ?? "";
  return url !== undefined && types.includes(type) ? { url: mediaSrc(url), type } : undefined;
}

function vttTracks(
  rows: readonly { language: string; file: unknown }[] | null | undefined,
): { src: string; srclang: string; label: string }[] {
  // One track per language, the first of a language a draft holds twice (the block refuses it on
  // save, PR 95 review item 6).
  const seen = new Set<string>();
  return (rows ?? []).flatMap((row) => {
    const vtt = fileOf(row.file, ["text/vtt"]);
    if (vtt === undefined || seen.has(row.language)) return [];
    seen.add(row.language);
    return [
      {
        src: vtt.url,
        srclang: row.language,
        label: languageLabel(row.language),
      },
    ];
  });
}

function videoSource(block: Extract<LayoutBlock, { blockType: "video" }>): VideoSource | undefined {
  if (block.source === "embed") {
    const parsed = parseVideoUrl(block.url ?? "");
    return parsed === null ? undefined : { kind: "embed", ...parsed };
  }
  const file = fileOf(block.file, ["video/mp4", "video/webm"]);
  if (file === undefined) return undefined;
  const tracks = vttTracks(block.captions);
  const descriptions = vttTracks(block.descriptions);
  return {
    kind: "file",
    src: file.url,
    type: file.type as "video/mp4" | "video/webm",
    tracks,
    ...(descriptions.length > 0 ? { descriptions } : {}),
  };
}

/**
 * One content block of a page's layout as its section's view model, or `null` when it cannot be
 * drawn. A commerce block reads Medusa, an editorial list the journal: `resolveLayout` resolves
 * them.
 */
export function resolveBlock(block: LayoutBlock, context: ResolveContext): ResolvedBlock | null {
  const key = block.id ?? `${block.blockType}`;
  const settings = settingsOf(block);
  switch (block.blockType) {
    case "richText": {
      const section = parsed(RichTextSection, { settings });
      return section === undefined
        ? null
        : { key, blockType: "richText", section, content: block.content };
    }
    case "mediaWithText": {
      const section = parsed(MediaWithTextSection, {
        settings,
        heading: text(block.heading),
        image: mediaImage(block.media),
        imageSide: block.imageSide,
        links: (block.links ?? []).flatMap(
          (row) => sectionLink(row.link as LinkValue, context) ?? [],
        ),
      });
      return section === undefined
        ? null
        : {
            key,
            blockType: "mediaWithText",
            section,
            content: block.content ?? null,
          };
    }
    case "uspBar": {
      const section = parsed(UspBarSection, {
        settings,
        items: (block.items ?? []).map((item) => ({
          icon: item.icon,
          title: item.title,
          text: text(item.text),
        })),
      });
      return section === undefined ? null : { key, blockType: "uspBar", section };
    }
    case "logoCloud": {
      const section = parsed(LogoCloudSection, {
        settings,
        heading: text(block.heading),
        logos: (block.logos ?? []).flatMap((logo, index) => {
          const image = mediaImage(logo.image);
          if (image === undefined) return [];
          const href = text(logo.url);
          return [
            {
              id: logo.id ?? `logo-${index}`,
              name: logo.name,
              image: { ...image, alt: logo.name },
              ...(href !== undefined && href.startsWith("https://") ? { href } : {}),
            },
          ];
        }),
      });
      return section === undefined ? null : { key, blockType: "logoCloud", section };
    }
    case "faq": {
      const section = parsed(FaqSection, {
        settings,
        heading: text(block.heading),
        items: (block.items ?? []).map((item, index) => ({
          value: item.id ?? `question-${index}`,
          title: item.question,
          // A draft is saved before its required fields are filled (autosave): a row without its
          // answer has no paragraphs, so the contract leaves the block out instead of the page failing.
          answer: typeof item.answer === "string" ? paragraphs(item.answer) : [],
        })),
      });
      return section === undefined ? null : { key, blockType: "faq", section };
    }
    case "testimonials": {
      if ((block as { source?: string | null }).source === "reviews") return null;
      const section = parsed(TestimonialsSection, {
        settings,
        heading: text(block.heading),
        quotes: (block.quotes ?? []).map((quote, index) => ({
          id: quote.id ?? `quote-${index}`,
          quote: quote.quote,
          author: quote.author,
          role: text(quote.role),
          rating: quote.rating ?? undefined,
          avatar: mediaImage(quote.avatar),
        })),
      });
      return section === undefined ? null : { key, blockType: "testimonials", section };
    }
    case "video": {
      const section = parsed(VideoSection, {
        settings,
        heading: text(block.heading),
        title: block.title,
        caption: text(block.caption),
        transcript: text(block.transcript),
        poster: mediaImage(block.poster),
        source: videoSource(block),
      });
      return section === undefined ? null : { key, blockType: "video", section };
    }
    case "spacer": {
      const section = parsed(SpacerSection, {
        settings,
        size: block.size,
        divider: block.divider === true,
      });
      return section === undefined ? null : { key, blockType: "spacer", section };
    }
    case "newsletter": {
      const target = newsletterTarget(block.form, block.privacy as LinkValue, context);
      if (target === undefined) return null;
      // T82: `split`'s picture, resolved only for it; the stored variant goes into the parse, so
      // the contract refuses a `split` without one.
      const variant = storedVariant("newsletter", block.variant);
      const section = parsed(NewsletterSection, {
        settings,
        ...(variant === undefined ? {} : { variant }),
        heading: text(block.heading),
        text: text(block.text),
        image: variant === "split" ? mediaImage(block.media) : undefined,
        newsletter: { email: "", privacyHref: target.privacyHref },
      });
      return section === undefined
        ? null
        : {
            key,
            blockType: "newsletter",
            section,
            form: { id: target.formId, fieldName: target.fieldName },
          };
    }
    case "formBlock": {
      const form = populatedForm(block.form);
      if (form === undefined) return null;
      const stored = (form.fields ?? []) as StoredFormField[];
      const section = parsed(FormBlockSection, {
        settings,
        heading: text(block.heading),
        intro: text(block.intro),
        form: {
          id: String(form.id),
          fields: formFields(stored),
          submitLabel: text(form.submitButtonLabel),
        },
      });
      if (section === undefined) return null;
      const messages: Record<string, LexicalState> = {};
      for (const field of section.form.fields) {
        if (field.kind !== "message") continue;
        const message = stored.find((each) => each.id === field.id)?.message;
        if (message != null) messages[field.id] = message as LexicalState;
      }
      return {
        key,
        blockType: "formBlock",
        section,
        messages,
        confirmation: (form.confirmationMessage as LexicalState | null | undefined) ?? null,
      };
    }
    default:
      return null;
  }
}

const isCommerce = (
  block: LayoutBlock,
): block is Extract<LayoutBlock, { blockType: CommerceBlockType }> =>
  (COMMERCE_BLOCKS as readonly string[]).includes(block.blockType);

/** M8 D163: resolves a `testimonials` block sourced from featured reviews in the page's language. */
async function resolveReviewsTestimonials(
  block: Extract<LayoutBlock, { blockType: "testimonials" }>,
  context: ResolveContext,
  reviewsCtx: ReviewsContext,
): Promise<ResolvedBlock | null> {
  const key = block.id ?? "testimonials";
  const settings = settingsOf(block);
  const b = block as {
    product?: unknown;
    category?: unknown;
    collection?: unknown;
    minRating?: number | null;
    limit?: number | null;
    heading?: string | null;
  };
  const productId = b.product != null ? (liveMedusaId(b.product) ?? null) : undefined;
  const categoryId = b.category != null ? (liveMedusaId(b.category) ?? null) : undefined;
  const collectionId = b.collection != null ? (liveMedusaId(b.collection) ?? null) : undefined;
  if (productId === null || categoryId === null || collectionId === null) return null;

  const minRating =
    typeof b.minRating === "number" && Number.isInteger(b.minRating)
      ? Math.min(5, Math.max(1, b.minRating))
      : 4;
  const limit =
    typeof b.limit === "number" && Number.isInteger(b.limit)
      ? Math.min(12, Math.max(1, b.limit))
      : 6;

  const reviews = await reviewsCtx.featured({
    ...(productId === undefined ? {} : { productId }),
    ...(categoryId === undefined ? {} : { categoryId }),
    ...(collectionId === undefined ? {} : { collectionId }),
    minRating,
    language: context.market.language,
    limit,
  });
  if (reviews.length === 0) return null;

  const productIds = [...new Set(reviews.map((review) => review.product_id))];
  const titles = await reviewsCtx.productTitles(productIds);
  const locale = `${context.market.language}-${context.market.country.toUpperCase()}`;

  const section = parsed(TestimonialsSection, {
    settings,
    heading: text(b.heading),
    quotes: reviews.map((review) => {
      const productTitle = titles[review.product_id];
      const role =
        productTitle !== undefined && productTitle !== ""
          ? formatMessage(reviewsCtx.words.verifiedRole, { product: productTitle }, locale)
          : reviewsCtx.words.verifiedFallback;
      return {
        id: review.id,
        quote: review.body,
        author: review.author_name,
        role,
        rating: review.rating,
      };
    }),
    note: {
      text: reviewsCtx.words.policyNotice,
      ...(reviewsCtx.policy === undefined
        ? {}
        : {
            link: {
              label: reviewsCtx.words.policyLink,
              href: reviewsCtx.policy.href,
              ...(reviewsCtx.policy.external ? { external: true } : {}),
            },
          }),
    },
  });
  return section === undefined ? null : { key, blockType: "testimonials", section };
}

/**
 * How a block that reads a source as it resolves is read (PR 100 review, item 9): what the source
 * is called in the log, and the read, or `null` when the page has no such source. `undefined` for
 * a block that reads nothing (`resolveBlock`'s).
 */
function readingBlock(
  block: LayoutBlock,
  context: ResolveContext,
): { source: string; read: (() => Promise<ResolvedBlock | null>) | null } | undefined {
  const { commerce, posts, reviews } = context;
  if (isCommerce(block))
    return {
      source: "the catalog",
      read: commerce === undefined ? null : () => resolveCommerceBlock(block, context, commerce),
    };
  if (block.blockType === "editorialList")
    return {
      source: "the posts'",
      read: posts === undefined ? null : () => resolveEditorialList(block, context, posts),
    };
  if (
    block.blockType === "testimonials" &&
    (block as { source?: string | null }).source === "reviews"
  )
    return {
      source: "the reviews",
      read:
        reviews === undefined ? null : () => resolveReviewsTestimonials(block, context, reviews),
    };
  return undefined;
}

/**
 * A reading block, or `null` when its read fails (Medusa or Payload down or slow): that block is
 * left out, never the page. Next's own control-flow errors are rethrown.
 */
async function readOrSkip(
  block: LayoutBlock,
  { source, read }: { source: string; read: () => Promise<ResolvedBlock | null> },
): Promise<ResolvedBlock | null> {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    console.error(
      `[blocks] ${block.blockType} ${block.id ?? ""} left out: ${source} read failed`,
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

/**
 * A page's layout, resolved: the blocks that can be drawn, in the editor's order. The commerce
 * blocks read the market's catalog at the same time (T64), the editorial lists the journal (T66);
 * without `context.commerce` or `context.posts`, or when their read fails, they are left out.
 */
export async function resolveLayout(
  layout: Page["layout"] | undefined,
  context: ResolveContext,
): Promise<ResolvedBlock[]> {
  const resolved = await Promise.all(
    (layout ?? []).map(async (block) => {
      const reading = readingBlock(block, context);
      if (reading === undefined) return withVariant(resolveBlock(block, context), block);
      const { source, read } = reading;
      return read === null ? null : withVariant(await readOrSkip(block, { source, read }), block);
    }),
  );
  return resolved.flatMap((block) => block ?? []);
}

/**
 * D99: the block's stored `variant` goes on with its section's view model, and the section's export
 * draws that member. It is not parsed with the contract: a value the registry does not have (one
 * stored by a later version) still draws the block, as its first variant, and is logged once
 * (`pickVariant`), rather than leaving the block out.
 */
function withVariant(resolved: ResolvedBlock | null, block: LayoutBlock): ResolvedBlock | null {
  return resolved === null
    ? null
    : ({ ...resolved, section: { ...resolved.section, variant: block.variant } } as ResolvedBlock);
}
