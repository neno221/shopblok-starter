// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a). The promo
// banner's `strip` member: a thin band on the muted fill with the offer on one line where it fits
// (the heading, its first paragraph, the code to copy and the link), wrapping and centred on a
// phone; the end and the small print follow in small type. No picture: the band is for a page's
// top or between sections. A server component; the code's copy button is the only island.
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import {
  PromoCode,
  PromoEnds,
  PromoLink,
  PromoTerms,
  promoEnds,
  type PromoBannerSectionProps,
} from "./parts";

function PromoBannerStrip({
  settings,
  heading,
  text,
  code,
  terms,
  endsAt,
  link,
  copy,
  locale,
  timeZone,
  prefetch,
  className,
}: PromoBannerSectionProps) {
  const ends = promoEnds(endsAt, copy, locale, timeZone);
  return (
    <SectionFrame
      data-variant="strip"
      settings={settings}
      slot="promo-banner-section"
      className={className}
      innerClassName="max-w-none px-0 md:px-0 lg:px-0"
    >
      <div
        data-slot="promo-banner-strip"
        className="w-full border-y border-border bg-muted text-foreground"
      >
        <div className="mx-auto flex max-w-7xl min-w-0 flex-col items-center gap-1.5 px-4 py-2.5 text-center sm:px-6 lg:px-8">
          <div className="flex max-w-full min-w-0 flex-wrap items-center justify-center gap-3">
            <h2 className="text-sm font-semibold text-balance wrap-anywhere">{heading}</h2>
            {text?.[0] === undefined ? null : (
              <p className="text-sm text-pretty wrap-anywhere text-muted-foreground">{text[0]}</p>
            )}
            {/* The chip's status line is under the code: it keeps its room, so the row stays put. */}
            <PromoCode
              code={code}
              copy={copy}
              locale={locale}
              className="pt-6.5 [&_[data-slot=button]]:border-border [&_[data-slot=button]]:bg-background [&_[data-slot=button]]:text-foreground [&_[data-slot=button]]:hover:bg-muted [&_[data-slot=copy-code-chip-box]]:gap-2 [&_[data-slot=copy-code-chip-box]]:rounded-md [&_[data-slot=copy-code-chip-box]]:bg-background [&_[data-slot=copy-code-chip-box]]:px-2 [&_[data-slot=copy-code-chip-box]]:py-0.5 [&_[data-slot=copy-code-chip-code]]:py-0.5 [&_[data-slot=copy-code-chip-code]]:text-xs [&_[data-slot=copy-code-chip-code]]:tracking-[0.18em]"
            />
            <PromoLink link={link} copy={copy} prefetch={prefetch} />
          </div>
          {ends === undefined && terms === undefined ? null : (
            <div className="flex max-w-full flex-wrap justify-center gap-x-4 gap-y-1">
              <PromoEnds ends={ends} />
              <PromoTerms terms={terms} />
            </div>
          )}
        </div>
      </div>
    </SectionFrame>
  );
}

export { PromoBannerStrip };
