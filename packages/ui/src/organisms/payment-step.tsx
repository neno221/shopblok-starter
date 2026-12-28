// Ours (T39, SETUP.md "Cart, checkout and account organisms (T39)"; SPEC §8.4, D48). The checkout's
// payment as one plain `<form>` (D48: it posts without JavaScript): a fieldset named "Payment" with
// one radio group (`name="paymentMethod"`), the customer's saved cards first ("Your saved cards":
// the mark, "Visa ending in 4242", the expiry, "Default"; an expired card is there but cannot be
// chosen, and says "Expired 09/2026" in words), then the region's ways to pay as PaymentMethodCards
// ("Other ways to pay" when there are saved cards). With neither, it offers the system payment
// (Medusa's `pp_system_default`, "Pay later"), chosen, so a shop with no provider can still take
// orders. While a way that takes card details is chosen (`kind: "card"`), a box under the group holds
// the slot for Stripe's Payment Element (M6) and, for a customer who may keep a card, "Save this card
// for next time"; the box follows the radio by CSS (`has-[…:checked]`), so it shows before any
// script runs. The chosen way starts from `selected` (or the system payment). `error` is a sentence in
// a polite status region that is always in the form, tied to the fieldset ("Choose how you would like
// to pay."); `status="pending"` holds the submit (`aria-disabled`, `type="button"`, a hidden disabled
// submit first, as AddressForm does). A server component: the choice is the browser's radio state.
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import type {
  PaymentMethod,
  PaymentStep as PaymentStepContent,
  SavedPaymentMethod,
} from "@shopblok/registry/contracts";
import { Badge } from "@shopblok/ui/atoms/badge";
import { Button } from "@shopblok/ui/atoms/button";
import { Spinner } from "@shopblok/ui/atoms/spinner";
import { cn } from "@shopblok/ui/lib/utils";
import { PaymentMethodCard } from "@shopblok/ui/molecules/payment-method-card";
import { RadioCard } from "@shopblok/ui/molecules/radio-card";
import {
  expiryText,
  isExpired,
  SavedMethodMark,
  savedMethodName,
} from "@shopblok/ui/molecules/saved-payment-method-card";
import { CircleAlertIcon } from "lucide-react";
import { useId } from "react";
import type * as React from "react";

/**
 * What went wrong with the last submit: nothing chosen, or the server could not save it; or (M6
 * T100) a payment the provider refused on the review page, with its reason (`declined`) or none
 * (`unpaid`).
 */
type PaymentStepError = "required" | "failed" | "declined" | "unpaid";

type PaymentStepProps = Omit<
  React.ComponentProps<"form">,
  "children" | "action" | "method" | "onSubmit"
> &
  PaymentStepContent & {
    /** The wording: the step's own, PaymentMethodCard's, and the brands' names. */
    copy: {
      step: Messages["organisms"]["paymentStep"];
      method: Messages["molecules"]["paymentMethodCard"];
      brands: Messages["atoms"]["payment"];
    };
    /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
    locale: string;
    /** The time to judge a card's expiry by, an ISO timestamp from the caller: never the server's clock. */
    now: string;
    /** What `<form action>` takes: M3's server action, or a URL (the form is then posted). */
    action?: React.ComponentProps<"form">["action"];
    /**
     * Stripe's Payment Element (M6), drawn while a card is chosen. Without it the box says that
     * paying online needs scripts (`noScript`): what a browser without them shows, and what the
     * design system draws in the Element's place.
     */
    paymentElement?: React.ReactNode;
    status?: "idle" | "pending";
    error?: PaymentStepError;
    /** `declined`'s reason: the provider's own sentence, in the market's language. */
    errorReason?: string;
    /**
     * The error's id, when the page links to it (the return from a refused payment lands on it,
     * WCAG 2.4.3); one of its own otherwise.
     */
    errorId?: string;
    /** The submit's words when the page has its own ("Place order"). */
    submitLabel?: string;
  };

/** The system payment: what Medusa offers when a region has no provider. */
const SYSTEM_ID = "pp_system_default";

function PaymentStep({
  saved,
  methods,
  selected,
  canSave,
  saveForLater,
  copy,
  locale,
  now,
  action,
  paymentElement,
  status = "idle",
  error,
  errorReason,
  errorId: givenErrorId,
  submitLabel,
  className,
  ...props
}: PaymentStepProps) {
  const id = useId();
  const errorId = givenErrorId ?? `${id}-error`;
  const savedId = `${id}-saved`;
  const methodsId = `${id}-methods`;
  const words = copy.step;
  const pending = status === "pending";
  // An expired card is drawn but cannot be chosen, so it is no offer: with only those and no
  // methods, the system payment is the one choice.
  const system = saved.every((card) => isExpired(card, now)) && methods.length === 0;
  const takesCards = methods.some((method) => method.kind === "card");
  const name = "paymentMethod";
  return (
    <form
      data-slot="payment-step"
      action={action}
      method={typeof action === "function" ? undefined : "post"}
      aria-busy={pending ? true : undefined}
      className={cn("group/payment flex min-w-0 flex-col gap-5", className)}
      {...props}
    >
      {/* Enter in a field submits a form; a disabled default button stops it while it is sent. */}
      {pending ? <button type="submit" disabled hidden tabIndex={-1} aria-hidden="true" /> : null}
      <div
        data-slot="payment-step-panel"
        className="flex min-w-0 flex-col gap-5 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
      >
        <fieldset
          data-slot="payment-step-methods"
          aria-describedby={error === undefined ? undefined : errorId}
          aria-invalid={error === "required" ? true : undefined}
          className="flex min-w-0 flex-col gap-4"
        >
          <legend className="mb-3 text-sm leading-snug font-semibold wrap-anywhere">
            {words.legend}
          </legend>
          {saved.length === 0 ? null : (
            <div role="group" aria-labelledby={savedId} className="flex min-w-0 flex-col gap-2">
              <p
                id={savedId}
                className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere"
              >
                {words.saved}
              </p>
              {saved.map((card) => (
                <SavedCardOption
                  key={card.id}
                  card={card}
                  name={name}
                  checked={selected === card.id}
                  copy={copy}
                  locale={locale}
                  now={now}
                />
              ))}
            </div>
          )}
          {methods.length === 0 ? null : (
            <div
              role="group"
              aria-labelledby={saved.length === 0 ? undefined : methodsId}
              className="flex min-w-0 flex-col gap-2"
            >
              {saved.length === 0 ? null : (
                <p
                  id={methodsId}
                  className="text-xs font-medium tracking-wide text-muted-foreground uppercase wrap-anywhere"
                >
                  {words.methods}
                </p>
              )}
              {methods.map((method: PaymentMethod) => (
                <PaymentMethodCard
                  key={method.id}
                  method={method}
                  name={name}
                  required
                  checked={selected === method.id}
                  copy={{ card: copy.method, brands: copy.brands }}
                  locale={locale}
                />
              ))}
            </div>
          )}
          {system ? <SystemOption name={name} copy={words} /> : null}
        </fieldset>
        {takesCards ? (
          <div
            data-slot="payment-step-details"
            className="hidden min-w-0 flex-col gap-3 rounded-lg border border-dashed border-border bg-muted/30 p-4 group-has-[[data-kind=card]_input:checked]/payment:flex"
          >
            <p className="text-sm font-medium wrap-anywhere">{words.details}</p>
            {paymentElement ?? (
              <p
                data-slot="payment-step-no-script"
                className="text-xs leading-relaxed text-muted-foreground wrap-break-word"
              >
                {words.noScript}
              </p>
            )}
            {canSave ? (
              <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  name="saveForLater"
                  value="true"
                  defaultChecked={saveForLater}
                  className="size-4 shrink-0 rounded accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <span className="min-w-0 wrap-anywhere">{words.save}</span>
              </label>
            ) : null}
          </div>
        ) : null}
      </div>
      <div role="status" aria-live="polite" data-slot="payment-step-status">
        {error === undefined ? null : (
          <p
            id={errorId}
            tabIndex={-1}
            className="flex scroll-mt-4 items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm leading-snug text-destructive-foreground outline-none"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <span className="min-w-0 wrap-break-word">
              {error === "declined"
                ? formatMessage(words.errors.declined, { reason: errorReason ?? "" }, locale)
                : words.errors[error]}
            </span>
          </p>
        )}
      </div>
      <Button
        type={pending ? "button" : "submit"}
        size="lg"
        disabled={pending}
        focusableWhenDisabled={pending}
        aria-busy={pending ? true : undefined}
        data-slot="payment-step-submit"
        className="w-full max-w-full aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        {pending ? <Spinner aria-hidden="true" label={words.submitting} /> : null}
        <span className="min-w-0 wrap-anywhere">
          {pending ? words.submitting : (submitLabel ?? words.submit)}
        </span>
      </Button>
    </form>
  );
}

function SavedCardOption({
  card,
  name,
  checked,
  copy,
  locale,
  now,
}: {
  card: SavedPaymentMethod;
  name: string;
  checked: boolean;
  copy: PaymentStepProps["copy"];
  locale: string;
  now: string;
}) {
  const id = useId();
  const expired = isExpired(card, now);
  const {
    name: inWords,
    brand,
    brandName,
  } = savedMethodName(card, { card: copy.step.card, brands: copy.brands }, locale);
  const date = expiryText(card, locale);
  const wallet = card.kind === "revolut_pay";
  return (
    <RadioCard
      data-kind="saved"
      data-expired={expired ? "" : undefined}
      name={name}
      value={card.id}
      required
      checked={expired ? false : checked}
      disabled={expired}
      labelledBy={`${id}-name`}
      describedBy={
        [wallet ? null : `${id}-expiry`, card.isDefault ? `${id}-default` : null]
          .filter(Boolean)
          .join(" ") || undefined
      }
    >
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span id={`${id}-name`} className="min-w-0 flex-1 basis-40 font-medium wrap-break-word">
          {inWords}
        </span>
        <SavedMethodMark brand={brand} label={brandName} size="md" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground empty:hidden">
        {wallet ? null : (
          <span
            id={`${id}-expiry`}
            className={cn("flex items-center gap-1.5", expired && "text-destructive")}
          >
            {expired ? <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
            {formatMessage(expired ? copy.step.expired : copy.step.expires, { date }, locale)}
          </span>
        )}
        {card.isDefault ? (
          <Badge id={`${id}-default`} variant="secondary">
            {copy.step.default}
          </Badge>
        ) : null}
      </span>
    </RadioCard>
  );
}

function SystemOption({
  name,
  copy,
}: {
  name: string;
  copy: Messages["organisms"]["paymentStep"];
}) {
  const id = useId();
  return (
    <RadioCard
      data-kind="manual"
      name={name}
      value={SYSTEM_ID}
      checked
      labelledBy={`${id}-name`}
      describedBy={`${id}-text`}
    >
      <span id={`${id}-name`} className="font-medium wrap-break-word">
        {copy.systemName}
      </span>
      <span id={`${id}-text`} className="text-sm text-muted-foreground wrap-break-word">
        {copy.systemText}
      </span>
    </RadioCard>
  );
}

export { PaymentStep, SYSTEM_ID };
export type { PaymentStepError, PaymentStepProps };
