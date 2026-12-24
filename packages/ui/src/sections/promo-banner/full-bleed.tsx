// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a, D100, D103). The
// promo banner's `full-bleed` member: the editor's picture fills the band from edge to edge and the
// offer lies over it at the start, on the `overlay` token's scrim (D100's rule for text on a
// picture: light text keeps 5.7:1 on a white photo, with the tokens inside remapped so the code's
// box, the link and the focus ring keep their contrast). The band starts at the section's top edge,
// so when the banner opens a page the transparent header lies over its picture, which the section
// says with `data-under-header` (`SectionFrame`'s `underHeader`, D103, T80's rule). The contract
// refuses this member without a picture. A server component; the code's copy button is the only
// island.
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import {
  SectionFrame,
  SectionHeading,
  sectionFrameClasses,
} from "@shopblok/ui/sections/section-frame";
import { overlayTokens } from "../overlay-tokens";
import {
  PromoCode,
  PromoEnds,
  PromoLink,
  PromoTerms,
  PromoText,
  promoEnds,
  type PromoBannerSectionProps,
} from "./parts";

function PromoBannerFullBleed({
  settings,
  heading,
  text,
  code,
  terms,
  endsAt,
  image,
  link,
  copy,
  locale,
  timeZone,
  prefetch,
  headingLevel,
  className,
}: PromoBannerSectionProps) {
  const { inner } = sectionFrameClasses(settings);
  const ends = promoEnds(endsAt, copy, locale, timeZone);
  return (
    <SectionFrame
      data-variant="full-bleed"
      // Only a picture behind the words lets the transparent header lie over the banner (D103).
      underHeader={image !== undefined}
      settings={settings}
      slot="promo-banner-section"
      // The band starts at the section's top edge; the section's space stays under it.
      className={cn("pt-0 md:pt-0", className)}
      innerClassName="max-w-none px-0 md:px-0 lg:px-0"
    >
      <div
        data-slot="promo-banner-band"
        className="relative isolate flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-xl bg-overlay md:min-h-[30rem]"
      >
        {image === undefined ? null : (
          <Image
            src={image.src}
            alt={image.alt}
            radius="none"
            sizes="100vw"
            // The page's first picture when the band holds its `<h1>` (its LCP), as the overlay hero.
            priority={headingLevel === 1}
            className="absolute inset-0 -z-20 aspect-auto h-full"
            data-slot="promo-banner-image"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-overlay md:bg-transparent md:bg-linear-to-r md:from-overlay md:from-55% md:via-overlay/85 md:to-overlay/40 md:rtl:bg-linear-to-l"
        />
        <div className={cn(inner, "py-10 md:py-14")}>
          <div
            data-slot="promo-banner-scrim"
            className={cn("flex max-w-xl min-w-0 flex-col items-start gap-4", overlayTokens)}
          >
            <PromoEnds ends={ends} variant="badge" />
            <SectionHeading
              level={headingLevel}
              className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl md:text-4xl"
            >
              {heading}
            </SectionHeading>
            <PromoText text={text} />
            <PromoCode code={code} copy={copy} locale={locale} />
            <PromoLink link={link} copy={copy} prefetch={prefetch} />
            <PromoTerms terms={terms} />
          </div>
        </div>
      </div>
    </SectionFrame>
  );
}

export { PromoBannerFullBleed };
