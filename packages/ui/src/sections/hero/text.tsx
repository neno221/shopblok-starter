// Ours (T80, SETUP.md "Hero variants and the transparent header (T80)"; M5 plan §1a). The hero's
// `text` member: words only, the heading in display type, no picture (an editor's picture is not
// drawn), then the products if the source has any. Nothing lies under the transparent header here:
// the section has no `data-under-header` (D103). A server component.
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import {
  HeroActions,
  HeroEyebrow,
  HeroHeading,
  HeroProducts,
  HeroSubheading,
  type HeroSectionProps,
} from "./parts";

function HeroText({
  settings,
  eyebrow,
  heading,
  subheading,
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
  return (
    <SectionFrame
      data-variant="text"
      settings={settings}
      slot="hero-section"
      className={className}
      innerClassName="flex flex-col gap-8 lg:gap-10"
    >
      <div className="flex max-w-5xl min-w-0 flex-col items-start gap-5 md:gap-6">
        <HeroEyebrow variant="outline" className="bg-card">
          {eyebrow}
        </HeroEyebrow>
        <HeroHeading
          level={headingLevel}
          className="text-3xl leading-[1.05] font-semibold tracking-tight text-balance md:text-5xl lg:text-6xl"
        >
          {heading}
        </HeroHeading>
        {subheading === undefined && countdown === undefined && links.length === 0 ? null : (
          <div className="flex w-full flex-col items-start gap-5 border-t border-border pt-6">
            <HeroSubheading>{subheading}</HeroSubheading>
            <HeroActions
              countdown={countdown}
              links={links}
              copy={copy}
              locale={locale}
              timeZone={timeZone}
              frozen={frozen}
              prefetch={prefetch}
            />
          </div>
        )}
      </div>
      {products.length === 0 ? null : (
        <div className="border-t border-border pt-8">
          <HeroProducts
            products={products}
            copy={copy}
            locale={locale}
            headingLevel={headingLevel}
            prefetch={prefetch}
          />
        </div>
      )}
    </SectionFrame>
  );
}

export { HeroText };
