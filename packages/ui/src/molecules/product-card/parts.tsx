// Ours (T32, SETUP.md "Product molecules (T32)"): the parts the ten ProductCard variants are built
// from. ReUI Nova overhaul: Nova Badge tones, 500ms hover zoom, 18px swatch discs with optional
// active ring, compact 32px Button quick-add, 28px floating action button slots, and ring-ring/50
// stretched-link focus. The card is one link: the title's, stretched over the card by its `::after`
// (the root is the positioned box, so no part between the root and the link may be positioned, and
// a variant that layers things uses a grid), and any other control sits outside the link and above
// it (`relative z-10`), so nothing interactive is nested in a link. A server component throughout:
// nothing here has state or an event.
import type { Messages } from "@shopblok/i18n";
import { formatMessage, formatNumber } from "@shopblok/i18n/format";
import type { ColorSwatch, ProductCard } from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Button } from "@shopblok/ui/atoms/button";
import { Image, type ImageProps } from "@shopblok/ui/atoms/image";
import { Link } from "@shopblok/ui/atoms/link";
import { Rating } from "@shopblok/ui/atoms/rating";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { cn } from "@shopblok/ui/lib/utils";
import { PriceBlock } from "@shopblok/ui/molecules/price-block";
import { CheckIcon, CircleAlertIcon, Loader2Icon } from "lucide-react";
import NextImage from "next/image";
import type * as React from "react";

/** The strings of a card: its own, and its price's. */
type ProductCardCopy = {
  card: Messages["molecules"]["productCard"];
  priceBlock: Messages["molecules"]["priceBlock"];
};

type HeadingElement = "h2" | "h3" | "h4" | "h5" | "h6";

/** What every variant takes. Other attributes go to the card's `<article>`. */
type ProductCardProps = Omit<React.ComponentProps<"article">, "children"> & {
  product: ProductCard;
  copy: ProductCardCopy;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /**
   * The width the picture is drawn at, per breakpoint (`(min-width: 768px) 25vw, 50vw`), which
   * picks the source to download. Required: the caller knows the grid the card sits in.
   */
  sizes: string;
  /** The title's heading element: `h3` by default, for a card in a section that has an `h2`. */
  heading?: HeadingElement;
  /**
   * The title link's `prefetch` (next/link). Unset, Next prefetches the product page's shell when
   * the card comes into view, as a shop wants; the DS page sets `false`, because the product pages
   * do not exist before M3 and each prefetch would answer 404.
   */
  prefetch?: boolean | null;
  /**
   * The standard card's title lines (two unless given): a section of narrow columns gives three,
   * so a long name is not cut after a few words (W7 review item 9).
   */
  titleLines?: 2 | 3;
  /** Optional interactive action(s) (e.g. compare toggle) placed top-end over the card image. */
  actions?: React.ReactNode;
};

type QuickAddStatus = "idle" | "adding" | "added" | "error";

/** The shapes a card's picture can take: Image's three, and the editorial variant's taller one. */
type Aspect = "square" | "portrait" | "tall" | "editorial";

// `frame` is the aspect-ratio class of the Image atom's `ratio`, or the editorial one that replaces
// it; the card with no picture draws the same frame.
const ASPECTS: Record<Aspect, { ratio: NonNullable<ImageProps["ratio"]>; frame: string }> = {
  square: { ratio: "square", frame: "aspect-square" },
  portrait: { ratio: "portrait", frame: "aspect-[4/5]" },
  tall: { ratio: "tall", frame: "aspect-[3/4]" },
  editorial: { ratio: "tall", frame: "aspect-[2/3]" },
};

const RADII = {
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  xl: "rounded-xl",
  none: "rounded-none",
} as const;

type Radius = keyof typeof RADII;

const CARD_ACTIONS_BUTTON_CLASS =
  "[&_button]:size-7 [&_button]:rounded-full [&_button]:after:-inset-[9px]";

const isSoldOut = (product: ProductCard) => product.stock.status === "out";

// `Link` takes whatever `next/link` takes, which an app with typed routes narrows to its own
// routes. The card's `href` is a string the app built, so the cast follows the app's type.
type LinkHref = React.ComponentProps<typeof Link>["href"];
const toHref = (href: string) => href as LinkHref;

// --- Badges ----------------------------------------------------------------------------------

type CardBadge = {
  kind: "sold-out" | "sale" | "new" | "bestseller" | "custom" | "low-stock";
  label: string;
};

const BADGE_ORDER = ["sale", "new", "bestseller", "custom"] as const;

/**
 * At most `max` badges, sold out first (a product that cannot be bought says so before anything
 * else), then sale, new, bestseller and the merchant's own label (SBP, product-card.md).
 */
function cardBadges(
  product: ProductCard,
  copy: ProductCardCopy["card"],
  { max = 2, soldOutOnly = false } = {},
): CardBadge[] {
  const found: CardBadge[] = [];
  if (isSoldOut(product)) found.push({ kind: "sold-out", label: copy.soldOut });
  if (!soldOutOnly) {
    const ranked = [...product.badges].sort(
      (a, b) => BADGE_ORDER.indexOf(a.kind) - BADGE_ORDER.indexOf(b.kind),
    );
    for (const badge of ranked)
      found.push({
        kind: badge.kind,
        label: badge.kind === "custom" ? badge.label : copy.badges[badge.kind],
      });
  }
  return found.slice(0, max);
}

// ReUI Nova Badge tone variants; `low-stock` uses `warning-light` when passed by a caller with
// localized stock copy.
const badgeStyles: Record<
  CardBadge["kind"],
  { variant: "default" | "secondary" | "destructive-solid" | "warning-light"; classes: string }
> = {
  "sold-out": { variant: "secondary", classes: "" },
  sale: { variant: "destructive-solid", classes: "" },
  new: { variant: "default", classes: "" },
  bestseller: { variant: "secondary", classes: "" },
  custom: { variant: "secondary", classes: "" },
  "low-stock": { variant: "warning-light", classes: "" },
};

// `radius="full"` matches ReUI Nova single-line pills; `rounded-xl` keeps corners off text if a long
// localized custom label wraps across multiple lines (a single 20px-tall line still renders a pill).
function CardBadges({ badges, className }: { badges: CardBadge[]; className?: string }) {
  if (badges.length === 0) return null;
  return (
    <div
      data-slot="product-card-badges"
      className={cn("flex min-w-0 flex-wrap items-start gap-1", className)}
    >
      {badges.map((badge, index) => (
        <Badge
          // By place: two badges can share a kind and a label (PR 54 review); the list is static.
          key={index}
          data-kind={badge.kind}
          radius="full"
          variant={badgeStyles[badge.kind].variant}
          className={cn("rounded-xl wrap-anywhere", badgeStyles[badge.kind].classes)}
        >
          {badge.label}
        </Badge>
      ))}
    </div>
  );
}

// --- Root and media --------------------------------------------------------------------------

type CardRootProps = Omit<React.ComponentProps<"article">, "children"> & {
  product: ProductCard;
  variant: string;
  children: React.ReactNode;
};

/** The card's `<article>`: the positioned box the title's link is stretched over. */
function CardRoot({ product, variant, className, children, ...props }: CardRootProps) {
  return (
    <article
      data-slot="product-card"
      data-variant={variant}
      data-sold-out={isSoldOut(product) ? "" : undefined}
      className={cn("group/card relative isolate min-w-0", className)}
      {...props}
    >
      {children}
    </article>
  );
}

type CardMediaProps = {
  product: ProductCard;
  sizes: string;
  aspect: Aspect;
  radius?: Radius;
  /** Over the picture, top-start. Nothing: none. */
  badges?: CardBadge[];
  /** Optional interactive action(s) placed top-end over the picture. */
  actions?: React.ReactNode;
  /** Extra classes merged into the picture element's classes. */
  imageClassName?: string;
  /** Layers over the first picture (the image-swap variant's second one). */
  children?: React.ReactNode;
  className?: string;
};

/**
 * The first picture, in a frame that keeps its shape, with the badges top-start over it. A sold-out
 * product's picture is dimmed (the mark says why). A card with no picture keeps the frame.
 */
function CardMedia({
  product,
  sizes,
  aspect,
  radius = "md",
  badges = [],
  actions,
  imageClassName,
  children,
  className,
}: CardMediaProps) {
  const image = product.images[0];
  const shape = ASPECTS[aspect];
  return (
    <div data-slot="product-card-media" className={cn("group/media relative min-w-0", className)}>
      <div
        className={cn(
          "relative overflow-hidden bg-muted",
          RADII[radius],
          isSoldOut(product) && "opacity-60",
        )}
      >
        {image === undefined ? (
          <div
            data-slot="product-card-no-image"
            aria-hidden="true"
            className={cn("w-full bg-muted", shape.frame, RADII[radius])}
          />
        ) : (
          <Image
            src={image.src}
            alt={image.alt}
            sizes={sizes}
            ratio={shape.ratio}
            radius={radius}
            className={shape.frame}
            imageClassName={cn(
              "transition-transform duration-500 ease-out group-hover/card:scale-105 motion-reduce:transition-none motion-reduce:group-hover/card:scale-100",
              imageClassName,
            )}
          />
        )}
        {children}
      </div>
      <CardBadges
        badges={badges}
        className={cn(
          "absolute inset-x-2 top-2",
          actions !== undefined &&
            "pe-14 group-has-[[data-slot=product-card-actions]>*:nth-child(2)]/media:pe-26",
        )}
      />
      {actions === undefined ? null : (
        <div
          data-slot="product-card-actions"
          className={cn(
            "absolute end-2 top-2 z-20 flex items-center gap-1.5 empty:hidden",
            CARD_ACTIONS_BUTTON_CLASS,
          )}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

// --- Text ------------------------------------------------------------------------------------

/**
 * The title: a heading whose only content is the card's link. The link is at least 44 px high (D32)
 * and its `::after` covers the card, so the whole card is the target; the focus ring is drawn on
 * that `::after`, around the card. The title is clamped to `lines` with `data-truncate` (the one
 * place the design-system job lets text be cut); the link's name is the full title.
 */
function CardTitle({
  product,
  heading: Heading = "h3",
  prefetch,
  lines = 2,
  className,
  linkClassName,
}: {
  product: ProductCard;
  heading?: HeadingElement;
  prefetch?: boolean | null;
  /** Three where a row or a narrow column cuts most names after a few words (W7 review item 9). */
  lines?: 1 | 2 | 3;
  className?: string;
  /** The radius of the focus ring, which has to be the card's (`after:rounded-xl`). */
  linkClassName?: string;
}) {
  return (
    <Heading
      data-slot="product-card-title"
      className={cn(
        "min-w-0 text-sm leading-snug font-medium tracking-tight text-foreground",
        className,
      )}
    >
      <Link
        href={toHref(product.href)}
        prefetch={prefetch}
        className={cn(
          "block min-h-11 text-foreground no-underline focus-visible:ring-0 after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50",
          linkClassName,
        )}
      >
        <span
          data-truncate=""
          className={cn(
            "wrap-anywhere group-hover/card:underline",
            lines === 1 ? "line-clamp-1" : lines === 3 ? "line-clamp-3" : "line-clamp-2",
          )}
        >
          {product.title}
        </span>
      </Link>
    </Heading>
  );
}

function CardPrice({
  product,
  copy,
  locale,
  size,
  className,
}: {
  product: ProductCard;
  copy: ProductCardCopy;
  locale: string;
  size?: "sm" | "default" | "lg";
  className?: string;
}) {
  return (
    <PriceBlock
      price={product.price}
      copy={copy.priceBlock}
      locale={locale}
      size={size}
      className={className}
    />
  );
}

/**
 * The stars, named "4.6 out of 5, 128 reviews", and the count drawn beside them. A product with no
 * reviews shows nothing. The count is its own element, so in a narrow column it moves below the
 * stars instead of overflowing.
 */
function CardRating({
  product,
  copy,
  locale,
  className,
}: {
  product: ProductCard;
  copy: ProductCardCopy;
  locale: string;
  className?: string;
}) {
  const { rating } = product;
  if (rating === undefined || rating.count <= 0) return null;
  const label = formatMessage(
    copy.card.rating,
    {
      average: formatNumber(rating.average, locale, { maximumFractionDigits: 1 }),
      count: rating.count,
    },
    locale,
  );
  return (
    <div
      data-slot="product-card-rating"
      className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5", className)}
    >
      <Rating size="sm" value={rating.average} label={label} />
      <span aria-hidden="true" className="text-xs text-muted-foreground">
        {formatMessage(copy.card.ratingCount, { count: rating.count }, locale)}
      </span>
    </div>
  );
}

// --- Swatches --------------------------------------------------------------------------------

const MAX_SWATCHES = 5;

function SwatchDisc({ swatch, active = false }: { swatch: ColorSwatch; active?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block size-4.5 overflow-hidden rounded-full border border-border/70 bg-muted",
        active && "ring-2 ring-ring ring-offset-2 ring-offset-background",
      )}
      style={swatch.hex === undefined ? undefined : { backgroundColor: swatch.hex }}
    >
      {swatch.image === undefined ? null : (
        <NextImage src={swatch.image.src} alt="" fill sizes="18px" className="object-cover" />
      )}
      {swatch.available ? null : (
        <span className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-foreground" />
      )}
    </span>
  );
}

/**
 * The colours as a row of small discs, for display only (a swatch you can press belongs to the
 * product page's VariantSelector, and a control inside the card would nest in its link's area).
 * Each colour's name is read out, an unavailable one with that said; more than five show four and
 * "+N" for the rest.
 */
function CardSwatches({
  product,
  copy,
  locale,
  activeSwatchId,
  className,
}: {
  product: ProductCard;
  copy: ProductCardCopy;
  locale: string;
  activeSwatchId?: string;
  className?: string;
}) {
  const { swatches } = product;
  if (swatches.length === 0) return null;
  const shown = swatches.length > MAX_SWATCHES ? swatches.slice(0, MAX_SWATCHES - 1) : swatches;
  const rest = swatches.length - shown.length;
  return (
    <ul
      data-slot="product-card-swatches"
      aria-label={copy.card.swatches}
      className={cn("flex min-h-5 flex-wrap items-center gap-1.5", className)}
    >
      {shown.map((swatch) => {
        const active = activeSwatchId !== undefined && swatch.id === activeSwatchId;
        return (
          <li
            key={swatch.id}
            data-unavailable={swatch.available ? undefined : ""}
            data-active={active ? "" : undefined}
          >
            <SwatchDisc swatch={swatch} active={active} />
            <VisuallyHidden>
              {swatch.available ? swatch.label : `${swatch.label}, ${copy.card.swatchUnavailable}`}
            </VisuallyHidden>
          </li>
        );
      })}
      {rest > 0 ? (
        <li data-slot="product-card-swatches-more" className="flex items-center">
          <span aria-hidden="true" className="text-xs leading-none text-muted-foreground">
            {formatMessage(copy.card.moreCount, { count: rest }, locale)}
          </span>
          <VisuallyHidden>
            {formatMessage(copy.card.swatchesMore, { count: rest }, locale)}
          </VisuallyHidden>
        </li>
      ) : null}
    </ul>
  );
}

// --- Quick add -------------------------------------------------------------------------------

type QuickAddProps = {
  /**
   * What the form does when it is submitted, as `<form action>` takes it: M3 passes a server
   * action, a string is a URL (the design system passes the product's page).
   */
  action: React.ComponentProps<"form">["action"];
  /** `adding` shows a spinner and cannot be pressed; `added` and `error` are announced politely. */
  status?: QuickAddStatus;
};

/**
 * A form with the product's id and a submit button, outside the card's link and above its stretched
 * area. The form says what it asks for in a hidden `intent` (PR 54 review): `add`, with the
 * product's only variant as `variantId`, or `choose` when the product has more than one variant
 * or the card has no variant id (a card cannot say which to add: the action sends the shopper to
 * the product's page and adds nothing). The visible text is "Add to cart" or "Choose options";
 * the name adds the product's title after it, so the visible text stays inside the name (WCAG
 * 2.5.3) and a list of buttons can be told apart. A sold-out product's button is disabled and says
 * so. While `adding` the button is `aria-disabled` and, being a plain button then, submits nothing.
 */
function CardQuickAdd({
  product,
  copy,
  locale,
  action,
  status = "idle",
  variant = "outline",
  className,
}: QuickAddProps & {
  product: ProductCard;
  copy: ProductCardCopy;
  locale: string;
  variant?: "outline" | "default";
  className?: string;
}) {
  const text = copy.card.quickAdd;
  const soldOut = isSoldOut(product);
  const adding = status === "adding" && !soldOut;
  const variantId = product.variantCount === 1 ? product.variantId : undefined;
  const intent = variantId === undefined ? "choose" : "add";
  const label = soldOut
    ? copy.card.soldOut
    : adding
      ? text.adding
      : status === "added"
        ? text.added
        : intent === "choose"
          ? text.chooseOptions
          : text.add;
  return (
    <form
      action={action}
      data-slot="product-card-quick-add"
      data-status={status}
      data-intent={intent}
      className={cn("relative z-10 flex flex-col", className)}
    >
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="handle" value={product.handle} />
      {variantId === undefined ? null : <input type="hidden" name="variantId" value={variantId} />}
      <Button
        type={adding ? "button" : "submit"}
        variant={variant}
        size="default"
        disabled={soldOut || adding}
        focusableWhenDisabled={adding}
        aria-busy={adding ? true : undefined}
        className="w-full rounded-lg aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        {/* Decoration: the visible "Adding…" is the button's name; a Spinner is a status. */}
        {adding ? (
          <Loader2Icon
            aria-hidden="true"
            data-slot="product-card-quick-add-spinner"
            className="animate-spin motion-reduce:animate-[spin_3s_linear_infinite]"
          />
        ) : null}
        {status === "added" && !soldOut ? <CheckIcon aria-hidden="true" /> : null}
        <span data-slot="product-card-quick-add-label">{label}</span>
        <VisuallyHidden>
          {formatMessage(text.forProduct, { title: product.title }, locale)}
        </VisuallyHidden>
      </Button>
      <div role="status" aria-live="polite">
        {status === "added" && !soldOut ? <VisuallyHidden>{text.added}</VisuallyHidden> : null}
        {status === "error" && !soldOut ? (
          <p className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive">
            <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="wrap-anywhere">{text.error}</span>
          </p>
        ) : null}
      </div>
    </form>
  );
}

export {
  CARD_ACTIONS_BUTTON_CLASS,
  CardBadges,
  CardMedia,
  CardPrice,
  CardQuickAdd,
  CardRating,
  CardRoot,
  CardSwatches,
  CardTitle,
  cardBadges,
  isSoldOut,
};
export type {
  Aspect,
  CardBadge,
  HeadingElement,
  ProductCardCopy,
  ProductCardProps,
  QuickAddProps,
  QuickAddStatus,
  Radius,
};
