// Ours (T82, SETUP.md "Content and promotion block variants (T82)"; M5 plan §1a, D50). The promo
// banner's `countdown` member: the offer around a large countdown to its end, centred in a card:
// the heading and the words above, the time left in large digits (CountdownTimer, which counts from
// the `now` the server rendered at and never from the reader's clock, D50, so a prerendered page and
// its hydration agree), then the code to copy, the link and the small print. The countdown's
// sentence says when the offer ends, so the end is not written twice. The contract refuses this
// member without an end and a `now`. A server component; the clock and the code's copy button are
// its islands.
import { CountdownTimer } from "@shopblok/ui/molecules/countdown-timer";
import { Frame, FramePanel } from "@shopblok/ui/primitives/frame";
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

/** CountdownTimer drawn large in Nova mono tiles with its end line as a destructive-solid pill. */
const LARGE =
  "max-w-2xl items-center [&_[data-slot=countdown-timer-clock]]:w-full [&_[data-slot=countdown-timer-label]]:mb-4 [&_[data-slot=countdown-timer-label]]:inline-flex [&_[data-slot=countdown-timer-label]]:w-fit [&_[data-slot=countdown-timer-label]]:max-w-full [&_[data-slot=countdown-timer-label]]:rounded-sm [&_[data-slot=countdown-timer-label]]:bg-destructive [&_[data-slot=countdown-timer-label]]:px-2 [&_[data-slot=countdown-timer-label]]:py-0.5 [&_[data-slot=countdown-timer-label]]:text-center [&_[data-slot=countdown-timer-label]]:text-xs [&_[data-slot=countdown-timer-label]]:font-medium [&_[data-slot=countdown-timer-label]]:text-destructive-solid-foreground [&_[data-unit]]:rounded-lg [&_[data-unit]]:border [&_[data-unit]]:border-border [&_[data-unit]]:bg-background [&_[data-unit]]:px-2.5 [&_[data-unit]]:py-3 [&_[data-unit]>span:first-child]:font-mono [&_[data-unit]>span:first-child]:text-4xl [&_[data-unit]>span:first-child]:font-semibold [&_[data-unit]>span:first-child]:tabular-nums md:[&_[data-unit]>span:first-child]:text-5xl";

function PromoBannerCountdown({
  settings,
  heading,
  text,
  code,
  terms,
  endsAt,
  now,
  link,
  copy,
  locale,
  timeZone,
  prefetch,
  frozen,
  className,
}: PromoBannerSectionProps) {
  return (
    <SectionFrame
      data-variant="countdown"
      settings={settings}
      slot="promo-banner-section"
      className={className}
    >
      <Frame data-slot="promo-banner-countdown" className="mx-auto w-full max-w-3xl min-w-0">
        <FramePanel className="flex min-w-0 flex-col items-center gap-5 p-6 text-center sm:p-8 md:p-10">
          <h2 className="text-3xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-4xl">
            {heading}
          </h2>
          <PromoText text={text} className="items-center" />
          {endsAt === undefined || now === undefined ? (
            <PromoEnds ends={promoEnds(endsAt, copy, locale, timeZone)} variant="badge" />
          ) : (
            <CountdownTimer
              countdown={{ endsAt, now }}
              copy={copy.countdown}
              locale={locale}
              timeZone={timeZone}
              frozen={frozen}
              className={LARGE}
            />
          )}
          <PromoCode
            code={code}
            copy={copy}
            locale={locale}
            className="items-center [&_[data-slot=copy-code-chip-box]]:bg-muted/40"
          />
          <PromoLink link={link} copy={copy} prefetch={prefetch} className="justify-center" />
          <PromoTerms terms={terms} />
        </FramePanel>
      </Frame>
    </SectionFrame>
  );
}

export { PromoBannerCountdown };
