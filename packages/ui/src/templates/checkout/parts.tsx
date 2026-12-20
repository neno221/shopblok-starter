// Ours (T52, T86; SETUP.md "Cart and checkout (T52)", "Checkout and receipt variants (T86)"; D65,
// D99, SPEC §8.4, SBP layouts/checkout.md). What the checkout's layouts share, moved out of M3's
// `default.tsx` with no change to its pixels: the words, the ids, the props, the root, the alert of a
// failed step and each step's content.
// - **Contact and address:** the email field (outside AddressForm's markup but in its form, by the
//   form's id: AddressForm draws its own `<form>`), then AddressForm for the region's countries,
//   "Continue to delivery".
// - **Delivery and payment:** the cart's shipping options as ShippingOptionCards in a fieldset whose
//   radios join PaymentStep's form by its id (one form: the two choices are sent together), then
//   PaymentStep ("Pay later" in M3: Medusa's `pp_system_default`). With no option, what to do
//   instead: change the address.
// - **Review:** the email, the address (AddressCard), the delivery and the payment, each with an
//   "Edit" link back to its step, and the form that places the order.
// An action's failure comes back as `errors` (a field's kind, T34's, or the form's), drawn by the
// step's molecules beside their fields and, for the form, in an alert at the top of the step. Server
// components.
import { formatMessage, type Messages } from "@shopblok/i18n";
import type { CheckoutPage } from "@shopblok/registry/contracts";
import { Button, buttonVariants } from "@shopblok/ui/atoms/button";
import { Input } from "@shopblok/ui/atoms/input";
import { cn } from "@shopblok/ui/lib/utils";
import { AddressCard } from "@shopblok/ui/molecules/address-card";
import { AddressForm, type AddressFormErrors } from "@shopblok/ui/molecules/address-form";
import { FormErrorSummary, type FormErrorItem } from "@shopblok/ui/molecules/form-error-summary";
import { ShippingOptionCard } from "@shopblok/ui/molecules/shipping-option-card";
import type { CheckoutSteps } from "@shopblok/ui/organisms/checkout-steps";
import { PaymentStep } from "@shopblok/ui/organisms/payment-step";
import { CircleAlertIcon } from "lucide-react";
import NextLink from "next/link";
import type * as React from "react";
import { checkoutIds, type CheckoutStepKind } from "./ids";
import { PaymentLine, ShippingMethodLine, type PaymentLineCopy } from "./lines";

/** The payment line's words from the checkout's: a card's "{brand} ending in {last4}" and the brands. */
const paymentLineCopy = (copy: CheckoutCopy): PaymentLineCopy => ({
  card: copy.payment.step.card,
  brands: copy.payment.brands,
});

// The hrefs are strings the app built; `next/link` takes whatever the app's typed routes allow.
type LinkHref = React.ComponentProps<typeof NextLink>["href"];

type FormAction = React.ComponentProps<"form">["action"];

type CheckoutCopy = {
  page: Messages["templates"]["checkout"];
  frame: React.ComponentProps<typeof CheckoutSteps>["copy"];
  address: Messages["molecules"]["addressForm"];
  addressCard: Messages["molecules"]["addressCard"];
  shipping: Messages["molecules"]["shippingOptionCard"];
  payment: React.ComponentProps<typeof PaymentStep>["copy"];
  errorSummary?: Messages["molecules"]["formErrorSummary"];
};

/** The checkout's words from a whole catalog: its own, the frame's and the steps' molecules'. */
function checkoutCopy(messages: Messages): CheckoutCopy {
  const { atoms, molecules, organisms, templates } = messages;
  return {
    page: templates.checkout,
    frame: {
      steps: organisms.checkoutSteps,
      stepper: molecules.stepper,
      summary: organisms.orderSummary,
      rows: molecules.orderSummaryRow,
    },
    address: molecules.addressForm,
    addressCard: molecules.addressCard,
    shipping: molecules.shippingOptionCard,
    payment: {
      step: organisms.paymentStep,
      method: molecules.paymentMethodCard,
      brands: atoms.payment,
    },
    errorSummary: molecules.formErrorSummary,
  };
}

/** Why a step's action failed when no field is to blame: each is under `errors` in the copy. */
type CheckoutError = keyof Messages["templates"]["checkout"]["errors"];

/** What a step's action answered: the form's error, and each field's (T34's kinds). */
type CheckoutErrors = {
  form?: CheckoutError;
  email?: keyof Messages["templates"]["checkout"]["contact"]["errors"];
  address?: AddressFormErrors;
  /** No shipping option chosen. */
  shipping?: "required";
  /** No payment chosen, Medusa refused it, or (M6 T100) Stripe refused the payment. */
  payment?: "required" | "failed" | "declined" | "unpaid";
  /** `declined`'s reason: Stripe's own sentence, in the market's language. */
  paymentReason?: string;
};

type CheckoutTemplateProps = CheckoutPage & {
  copy: CheckoutCopy;
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /** The time a saved card's expiry is judged by (PaymentStep's), an ISO timestamp. */
  now: string;
  /** The step's form's action: the contact step's, the delivery step's or the order's. */
  action?: FormAction;
  errors?: CheckoutErrors;
  /** Flash token from `?f=` so repeated invalid submits with identical errors still focus the summary. */
  focusKey?: string;
  /**
   * The parts a provider fills (D42's per-visitor parts): `express`, the `express-rail` layout's
   * buttons above the first step (M6's Stripe, T102; without Stripe none, so the rail is not drawn);
   * `paymentElement`, Stripe's Payment Element in PaymentStep's box on the delivery step (M6 T100);
   * `placeOrder`, drawn inside the review's form, the island that confirms the payment before the
   * order is placed (M6 T100). Every layout draws them where its steps are.
   */
  slots?: {
    express?: React.ReactNode;
    paymentElement?: React.ReactNode;
    placeOrder?: React.ReactNode;
  };
  /** next/link's `prefetch` for every link; the design system passes `false`. */
  prefetch?: boolean | null;
  /** The element's id, the skip link's target. `main` unless given. */
  mainId?: string;
  /** `div` where the page has its `<main>` already (the design system's frame). */
  as?: "main" | "div";
  className?: string;
};

/** The layouts' root: the page's `<main>` with the family's `data-variant` and the step. */
function CheckoutRoot({
  variant,
  step,
  mainId = "main",
  as: Root = "main",
  className,
  children,
}: {
  variant: CheckoutPage["variant"];
  step: CheckoutStepKind;
  mainId?: string;
  as?: "main" | "div";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Root
      id={mainId}
      tabIndex={Root === "main" ? -1 : undefined}
      data-slot="checkout-template"
      data-variant={variant}
      data-step={step}
      className={cn(
        "mx-auto w-full max-w-7xl min-w-0 px-4 py-8 md:px-6 md:py-12 lg:px-8",
        Root === "main" && "focus:outline-none",
        className,
      )}
    >
      {children}
    </Root>
  );
}

/** A step's failure when no field is to blame: an alert at the top of the step. */
function CheckoutFormError({
  error,
  words,
}: {
  error: CheckoutError | undefined;
  words: CheckoutCopy["page"];
}) {
  if (error === undefined) return null;
  return (
    <p
      role="alert"
      data-slot="checkout-error"
      className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm leading-snug text-foreground"
    >
      <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
      <span className="min-w-0 wrap-break-word">{words.errors[error]}</span>
    </p>
  );
}

type StepProps<Kind extends CheckoutStepKind> = {
  step: Extract<CheckoutPage["step"], { kind: Kind }>;
  copy: CheckoutCopy;
  locale: string;
  now: string;
  action?: FormAction;
  errors: CheckoutErrors;
  focusKey?: string;
  prefetch?: boolean | null;
  ids: ReturnType<typeof checkoutIds>;
  slots?: CheckoutTemplateProps["slots"];
};

/** The first step: the email, in the address's form, and AddressForm. */
function ContactStep({ step, copy, locale, action, errors, focusKey, ids }: StepProps<"contact">) {
  const words = copy.page;
  const summaryErrors: FormErrorItem[] =
    errors.email === undefined
      ? []
      : [{ id: ids.email, message: words.contact.errors[errors.email] }];
  return (
    <div data-slot="checkout-contact" className="flex min-w-0 flex-col gap-4">
      <FormErrorSummary
        heading={copy.errorSummary?.heading ?? "Please fix the following:"}
        errors={summaryErrors}
        focusKey={focusKey}
        autoFocus="flash"
      />
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={ids.email} className="text-sm leading-snug font-medium">
          {words.contact.email}
        </label>
        <Input
          id={ids.email}
          form={ids.address}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          required
          defaultValue={step.email}
          aria-invalid={errors.email === undefined ? undefined : true}
          aria-describedby={
            errors.email === undefined ? ids.emailHint : `${ids.emailError} ${ids.emailHint}`
          }
        />
        {errors.email === undefined ? null : (
          <p
            id={ids.emailError}
            data-slot="checkout-email-error"
            className="flex items-start gap-1.5 text-sm leading-snug text-destructive"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <span className="min-w-0 wrap-break-word">{words.contact.errors[errors.email]}</span>
          </p>
        )}
        <p id={ids.emailHint} className="text-sm leading-snug text-muted-foreground">
          {words.contact.emailHint}
        </p>
      </div>
      <AddressForm
        id={ids.address}
        {...step.address}
        copy={copy.address}
        locale={locale}
        action={action}
        section="shipping"
        errors={errors.address}
        submitLabel={words.contact.submit}
      />
    </div>
  );
}

/** The second step: the shipping options, joined to PaymentStep's form, or the way back. */
function DeliveryStep({
  step,
  copy,
  locale,
  now,
  action,
  errors,
  focusKey,
  prefetch,
  ids,
  slots,
}: StepProps<"delivery">) {
  const words = copy.page;
  if (step.options.length === 0)
    return (
      <div
        data-slot="checkout-no-delivery"
        className="flex min-w-0 flex-col items-start gap-3 rounded-xl border p-4"
      >
        <p className="font-medium wrap-break-word">{words.delivery.none.title}</p>
        <p className="text-sm text-muted-foreground wrap-break-word">{words.delivery.none.text}</p>
        <NextLink
          href={step.addressHref as LinkHref}
          prefetch={prefetch}
          className={cn(buttonVariants({ variant: "outline" }), "max-w-full")}
        >
          {words.delivery.none.back}
        </NextLink>
      </div>
    );
  const shippingId = `${ids.shippingError}-fieldset`;
  const summaryErrors: FormErrorItem[] =
    errors.shipping === undefined ? [] : [{ id: shippingId, message: words.delivery.required }];
  return (
    <div data-slot="checkout-delivery" className="flex min-w-0 flex-col gap-6">
      <FormErrorSummary
        heading={copy.errorSummary?.heading ?? "Please fix the following:"}
        errors={summaryErrors}
        focusKey={focusKey}
        autoFocus="flash"
      />
      <fieldset
        id={shippingId}
        tabIndex={-1}
        data-slot="checkout-shipping"
        aria-describedby={errors.shipping === undefined ? undefined : ids.shippingError}
        aria-invalid={errors.shipping === undefined ? undefined : true}
        className="flex min-w-0 flex-col gap-2 outline-hidden focus-visible:rounded-xl focus-visible:ring-3 focus-visible:ring-ring"
      >
        <legend className="mb-3 text-base leading-snug font-semibold wrap-anywhere">
          {words.delivery.legend}
        </legend>
        {step.options.map((option) => (
          <ShippingOptionCard
            key={option.id}
            option={option}
            copy={copy.shipping}
            locale={locale}
            name="shippingOption"
            form={ids.payment}
            required
            defaultChecked={
              step.selected === option.id ||
              (step.selected === undefined && step.options.length === 1)
            }
          />
        ))}
        {errors.shipping === undefined ? null : (
          <p
            id={ids.shippingError}
            className="flex items-start gap-1.5 text-sm leading-snug text-destructive"
          >
            <CircleAlertIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-destructive"
            />
            <span className="min-w-0 wrap-break-word">{words.delivery.required}</span>
          </p>
        )}
      </fieldset>
      <PaymentStep
        id={ids.payment}
        {...step.payment}
        copy={copy.payment}
        locale={locale}
        now={now}
        action={action}
        error={errors.payment}
        {...(errors.paymentReason === undefined ? {} : { errorReason: errors.paymentReason })}
        errorId={ids.paymentError}
        paymentElement={slots?.paymentElement}
      />
    </div>
  );
}

/**
 * The form that places the order, with the terms' note above its button, and `island` (the payment's
 * confirmation, M6 T100) inside it.
 */
function PlaceOrderForm({
  copy,
  action,
  island,
}: {
  copy: CheckoutCopy;
  action?: FormAction;
  island?: React.ReactNode;
}) {
  const words = copy.page;
  return (
    <form
      data-slot="checkout-place-order"
      action={action}
      method={typeof action === "function" ? undefined : "post"}
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="text-sm leading-snug text-muted-foreground">{words.review.note}</p>
      {island}
      <Button type="submit" size="lg" className="w-full max-w-full md:w-auto md:self-start">
        {words.review.place}
      </Button>
    </form>
  );
}

/** The last step: each part chosen with its way back, and the form that places the order. */
function ReviewStep({ step, copy, locale, action, prefetch, slots }: StepProps<"review">) {
  const words = copy.page;
  const edit = { label: words.review.edit, name: words.review.editLabel };
  return (
    <div data-slot="checkout-review" className="flex min-w-0 flex-col gap-6">
      <ReviewPart
        title={words.review.contact}
        edit={edit}
        href={step.editHrefs.contact}
        locale={locale}
        prefetch={prefetch}
      >
        <p className="wrap-anywhere">{step.email}</p>
      </ReviewPart>
      <ReviewPart
        title={words.review.shipping}
        edit={edit}
        href={step.editHrefs.contact}
        locale={locale}
        prefetch={prefetch}
      >
        <AddressCard
          address={step.shippingAddress}
          copy={copy.addressCard}
          locale={locale}
          className="border-0 p-0"
        />
      </ReviewPart>
      <ReviewPart
        title={words.review.delivery}
        edit={edit}
        href={step.editHrefs.delivery}
        locale={locale}
        prefetch={prefetch}
      >
        <ShippingMethodLine
          method={step.shippingMethod}
          free={copy.shipping.free}
          locale={locale}
        />
      </ReviewPart>
      <ReviewPart
        title={words.review.payment}
        edit={edit}
        href={step.editHrefs.delivery}
        locale={locale}
        prefetch={prefetch}
      >
        <PaymentLine payment={step.payment} copy={paymentLineCopy(copy)} locale={locale} />
      </ReviewPart>
      <PlaceOrderForm copy={copy} action={action} island={slots?.placeOrder} />
    </div>
  );
}

/** The current step's content: the alert of a failed step, then its form. */
function CheckoutStepContent({
  step,
  copy,
  locale,
  now,
  action,
  errors = {},
  focusKey,
  prefetch,
  mainId = "main",
  slots,
}: Pick<
  CheckoutTemplateProps,
  | "step"
  | "copy"
  | "locale"
  | "now"
  | "action"
  | "errors"
  | "focusKey"
  | "prefetch"
  | "mainId"
  | "slots"
>) {
  const props = {
    copy,
    locale,
    now,
    action,
    errors,
    focusKey,
    prefetch,
    ids: checkoutIds(mainId),
    slots,
  };
  return (
    <>
      <CheckoutFormError error={errors.form} words={copy.page} />
      {step.kind === "contact" ? (
        <ContactStep step={step} {...props} />
      ) : step.kind === "delivery" ? (
        <DeliveryStep step={step} {...props} />
      ) : (
        <ReviewStep step={step} {...props} />
      )}
    </>
  );
}

/** The "Edit" link back to a step, named for its part ("Edit: Delivery"). */
function ReviewEditLink({
  href,
  title,
  edit,
  locale,
  prefetch,
  slot = "checkout-review-edit",
}: {
  href: string;
  title: string;
  edit: { label: string; name: string };
  locale: string;
  prefetch?: boolean | null;
  /** `checkout-review-edit` in the review, `checkout-one-page-edit` on a finished step. */
  slot?: string;
}) {
  return (
    <NextLink
      href={href as LinkHref}
      prefetch={prefetch}
      aria-label={formatMessage(edit.name, { part: title }, locale)}
      data-slot={slot}
      className={cn(buttonVariants({ variant: "ghost" }), "shrink-0")}
    >
      {edit.label}
    </NextLink>
  );
}

/** One part of the review: its heading, what was chosen, and the link back to its step. */
function ReviewPart({
  title,
  edit,
  href,
  locale,
  prefetch,
  children,
}: {
  title: string;
  edit: { label: string; name: string };
  href: string;
  locale: string;
  prefetch?: boolean | null;
  children: React.ReactNode;
}) {
  return (
    <section
      data-slot="checkout-review-part"
      className="flex min-w-0 flex-col gap-2 border-b pb-4 last-of-type:border-b-0"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h3 className="text-base leading-snug font-semibold wrap-anywhere">{title}</h3>
        <ReviewEditLink href={href} title={title} edit={edit} locale={locale} prefetch={prefetch} />
      </div>
      <div className="min-w-0 text-sm leading-snug">{children}</div>
    </section>
  );
}

export {
  CheckoutFormError,
  CheckoutRoot,
  CheckoutStepContent,
  ContactStep,
  DeliveryStep,
  PaymentLine,
  paymentLineCopy,
  PlaceOrderForm,
  ReviewEditLink,
  ReviewPart,
  ShippingMethodLine,
  checkoutCopy,
  checkoutIds,
};
export type {
  CheckoutCopy,
  CheckoutError,
  CheckoutErrors,
  CheckoutStepKind,
  CheckoutTemplateProps,
  StepProps,
};
