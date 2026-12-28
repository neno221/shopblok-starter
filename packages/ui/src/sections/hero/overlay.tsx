// Ours (T80, SETUP.md "Hero variants and the transparent header (T80)"; M5 plan §1a, D100, D103).
// The hero's `overlay` member: the editor's picture fills the band from edge to edge and the words
// lie over it at the start, on the `overlay` token's scrim (60 % black: light text keeps 5.7:1 on
// a white photo, D100's rule for text on a picture). Inside the scrim the tokens are remapped as
// the transparent header remaps them, so the links, the countdown and the focus ring keep their
// own contrast pairing with no class of ours on them. The band starts at the section's top edge
// (the section's space is under it): when the hero opens a page, the transparent header lies over
// its picture, which the section says with `data-under-header` (`SectionFrame`'s `underHeader`,
// with the widths the section shows at) and the shell's CSS rule reads (D103). The products, if any, follow the band on the section's surface. A server component.
import { Image } from "@shopblok/ui/atoms/image";
import { cn } from "@shopblok/ui/lib/utils";
import { CountdownTimer } from "@shopblok/ui/molecules/countdown-timer";
import { overlayTokens } from "../overlay-tokens";
import { SectionFrame, sectionFrameClasses } from "@shopblok/ui/sections/section-frame";
import {
  HeroEyebrow,
  HeroHeading,
  HeroLinks,
  HeroProducts,
  HeroSubheading,
  type HeroSectionProps,
} from "./parts";

function HeroOverlay({
  settings,
  eyebrow,
  heading,
  subheading,
  image,
  links,
  countdown,
  products,
  copy,
  locale,
  headingLevel = 2,
  timeZone,
  frozen,
  prefetch,
  className,
}: HeroSectionProps) {
  const { inner } = sectionFrameClasses(settings);
  const underHeader = image !== undefined;
  const band = (
    <div
      data-slot="hero-band"
      className={cn(
        "relative isolate flex min-h-[28rem] flex-col justify-end overflow-hidden md:min-h-[36rem] lg:min-h-[40rem]",
        !underHeader && "rounded-xl bg-muted ring-1 ring-foreground/10",
      )}
    >
      {image === undefined ? null : (
        <>
          <Image
            src={image.src}
            alt={image.alt}
            radius="none"
            sizes="100vw"
            priority={headingLevel === 1}
            className="absolute inset-0 -z-10 aspect-auto h-full"
            data-slot="hero-image"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-t from-overlay via-overlay/80 to-overlay/30"
          />
        </>
      )}
      <div className={cn(underHeader ? inner : "px-5 md:px-8", "py-8 md:py-12")}>
        <div
          data-slot="hero-scrim"
          className={cn(
            "flex w-full max-w-2xl min-w-0 flex-col items-start gap-4 rounded-xl bg-overlay p-6 backdrop-blur-xs md:gap-5 md:p-8",
            overlayTokens,
          )}
        >
          {/* `bg-card` stays opaque white inside `overlayTokens` (`--background` is remapped to transparent). */}
          <HeroEyebrow variant="success-light" className="border-success/25 bg-card">
            {eyebrow}
          </HeroEyebrow>
          <HeroHeading level={headingLevel}>{heading}</HeroHeading>
          <HeroSubheading>{subheading}</HeroSubheading>
          {countdown === undefined ? null : (
            <div className="w-full border-t border-overlay-foreground/20 pt-5">
              <CountdownTimer
                countdown={countdown}
                copy={copy.countdown}
                locale={locale}
                timeZone={timeZone}
                frozen={frozen}
              />
            </div>
          )}
          <HeroLinks links={links} newTabLabel={copy.newTab} prefetch={prefetch} />
        </div>
      </div>
    </div>
  );
  return (
    <SectionFrame
      data-variant="overlay"
      // Only a picture behind the words lets the transparent header lie over the hero (D103).
      underHeader={underHeader}
      settings={settings}
      slot="hero-section"
      // Edge-to-edge bands start at the section's top edge; the section's space stays under them.
      className={cn(underHeader && "pt-0 md:pt-0", className)}
      innerClassName={underHeader ? "max-w-none px-0 md:px-0 lg:px-0" : undefined}
    >
      {band}
      {products.length === 0 ? null : (
        <div className={cn(underHeader && inner, "pt-8 md:pt-12")}>
          <div className="border-t border-border pt-8">
            <HeroProducts
              products={products}
              copy={copy}
              locale={locale}
              headingLevel={headingLevel}
              prefetch={prefetch}
            />
          </div>
        </div>
      )}
    </SectionFrame>
  );
}

export { HeroOverlay };
