// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; D99). What the testimonials'
// members share, moved out of `standard.tsx` (T63) with the same classes, so the first member's
// pixels are unchanged: the props, the stars' name and the quote's card (the stars, the words and
// who said them, with a small picture of them if there is one, decoration). Server components.
import { formatMessage, formatNumber } from "@shopblok/i18n/format";
import type {
  Testimonial,
  TestimonialsSection as TestimonialsSectionData,
} from "@shopblok/registry/contracts";
import { Link } from "@shopblok/ui/atoms/link";
import { Rating } from "@shopblok/ui/atoms/rating";
import { cn } from "@shopblok/ui/lib/utils";
import { Card } from "@shopblok/ui/primitives/card";
import type { SectionsCopy } from "@shopblok/ui/sections/section-copy";
import { QuoteIcon } from "lucide-react";
import NextImage from "next/image";
import type * as React from "react";

const MAX_STARS = 5;

type LinkHref = React.ComponentProps<typeof Link>["href"];

type TestimonialsSectionProps = TestimonialsSectionData & {
  copy: Pick<SectionsCopy, "rating" | "testimonials" | "products"> & { newTab?: string };
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  prefetch?: boolean | null;
  className?: string;
};

type TestimonialCardProps = {
  quote: Testimonial;
  copy: Pick<SectionsCopy, "rating">;
  locale: string;
  /** Wrap the quote in a Nova Card (false for the single pull-quote). */
  framed?: boolean;
  /** `sm` = 32 px avatar (cards); `lg` = 40 px avatar (single pull-quote). */
  avatarSize?: "sm" | "lg";
  /** Render a subtle muted quote-mark accent (`wall`, `single`). */
  showQuoteAccent?: boolean;
  /** Hairline divider above the author row (`single`). */
  showFooterDivider?: boolean;
  /** The card's own classes (the single quote's size). */
  className?: string;
  /** The quote's own classes. */
  quoteClassName?: string;
};

/** One quote: its stars, the words in a blockquote, and who said them. */
function TestimonialCard({
  quote,
  copy,
  locale,
  framed = true,
  avatarSize = "sm",
  showQuoteAccent = false,
  showFooterDivider = false,
  className,
  quoteClassName,
}: TestimonialCardProps) {
  const avatarPx = avatarSize === "lg" ? 40 : 32;
  const figure = (
    <figure
      data-slot="testimonial"
      className={cn(
        "flex h-full min-w-0 flex-col gap-4",
        !framed && className,
      )}
    >
      {showQuoteAccent || quote.rating !== undefined ? (
        <div
          className={cn(
            "flex min-w-0 items-center gap-3",
            framed ? "justify-between" : "justify-center",
          )}
        >
          {quote.rating === undefined ? null : (
            <Rating
              size="sm"
              value={quote.rating}
              max={MAX_STARS}
              label={formatMessage(
                copy.rating,
                {
                  value: formatNumber(quote.rating, locale),
                  max: formatNumber(MAX_STARS, locale),
                },
                locale,
              )}
            />
          )}
          {showQuoteAccent ? (
            <QuoteIcon
              aria-hidden="true"
              className="size-5 shrink-0 text-muted-foreground/40"
            />
          ) : null}
        </div>
      ) : null}
      <blockquote
        className={cn("flex-1 text-sm leading-relaxed wrap-anywhere", quoteClassName)}
      >
        <p>{quote.quote}</p>
      </blockquote>
      <figcaption
        className={cn(
          "flex min-w-0 items-center gap-3",
          showFooterDivider && "w-full justify-center border-t border-border pt-6",
        )}
      >
        {quote.avatar === undefined ? null : (
          <NextImage
            src={quote.avatar.src}
            alt=""
            width={avatarPx}
            height={avatarPx}
            sizes={`${avatarPx}px`}
            className={cn(
              "shrink-0 rounded-full object-cover ring-1 ring-border",
              avatarSize === "lg" ? "size-10" : "size-8",
            )}
          />
        )}
        <span className="flex min-w-0 flex-col text-start">
          <span className="text-sm font-medium wrap-anywhere">{quote.author}</span>
          {quote.role === undefined ? null : (
            <span className="text-xs text-muted-foreground wrap-anywhere">{quote.role}</span>
          )}
        </span>
      </figcaption>
    </figure>
  );

  if (!framed) return figure;
  return (
    <Card className={cn("h-full min-w-0 gap-0 rounded-xl p-6 ring-1 ring-foreground/10", className)}>
      {figure}
    </Card>
  );
}

/** D160: honesty disclosure under testimonials sourced from customer reviews. */
function TestimonialsPolicyNote({
  note,
  newTabLabel,
  prefetch,
  className,
}: {
  note: TestimonialsSectionData["note"];
  newTabLabel?: string;
  prefetch?: boolean | null;
  className?: string;
}) {
  if (note === undefined) return null;
  return (
    <p
      data-slot="testimonials-policy"
      className={cn(
        "max-w-prose text-xs leading-relaxed text-muted-foreground wrap-anywhere",
        className,
      )}
    >
      {note.text}
      {note.link === undefined ? null : (
        <>
          {" "}
          <Link
            href={note.link.href as LinkHref}
            prefetch={prefetch}
            target={note.link.external ? "_blank" : undefined}
            newTabLabel={note.link.external ? newTabLabel : undefined}
          >
            {note.link.label}
          </Link>
        </>
      )}
    </p>
  );
}

export { TestimonialCard, TestimonialsPolicyNote };
export type { TestimonialsSectionProps };
