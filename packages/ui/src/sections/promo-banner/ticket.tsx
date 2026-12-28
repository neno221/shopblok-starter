// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a). The promo
// banner's `ticket` member: Shopblok's `Frame` coupon card styled with shadcn/ui base-nova tokens, centred in the section, with the offer
// inside `FramePanel` and the copyable code and action link in `FrameFooter`. The small print
// follows the frame. No picture. A server component; the code's copy button is the only island.
import { Frame, FrameFooter, FramePanel } from "@shopblok/ui/primitives/frame";
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import {
  PromoCode,
  PromoEnds,
  PromoLink,
  PromoTerms,
  PromoText,
  promoEnds,
  type PromoBannerSectionProps,
} from "./parts";

function PromoBannerTicket({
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
      data-variant="ticket"
      settings={settings}
      slot="promo-banner-section"
      className={className}
      innerClassName="flex flex-col items-center gap-4"
    >
      <Frame data-slot="promo-banner-ticket" className="w-full max-w-3xl min-w-0">
        <FramePanel className="flex min-w-0 flex-col items-start gap-3 p-6 md:p-8">
          <PromoEnds ends={ends} variant="badge-secondary" />
          <h2 className="text-2xl font-semibold tracking-tight text-balance wrap-anywhere md:text-3xl">
            {heading}
          </h2>
          <PromoText text={text} />
        </FramePanel>
        {code === undefined && link === undefined ? null : (
          <FrameFooter className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-6">
            <PromoCode
              code={code}
              copy={copy}
              locale={locale}
              className="[&_[data-slot=copy-code-chip-code]]:text-sm [&_[data-slot=copy-code-chip-code]]:font-semibold [&_[data-slot=copy-code-chip-code]]:tracking-[0.14em]"
            />
            <PromoLink link={link} copy={copy} prefetch={prefetch} className="justify-center" />
          </FrameFooter>
        )}
      </Frame>
      <PromoTerms terms={terms} className="max-w-3xl text-center" />
    </SectionFrame>
  );
}

export { PromoBannerTicket };
