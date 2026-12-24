// Ours (T86, SETUP.md "Checkout and receipt variants (T86)"; M5 plan §1a, D99, WCAG 2.4.3, 3.3.1).
// The `one-page` checkout: the three steps on one page, each a section with its own heading and
// anchor (`checkoutIds(mainId).step(kind)`). The steps done are summed up (`done`: what each chose)
// with an "Edit" link that opens that step again; the current one is open, with M3's own form and its
// errors where M3 draws them; the steps to come are closed, their headings only. Every step is still
// its own form posting to M3's action, so a change of the delivery never sends the address again;
// each action comes back to this page at the next step's anchor, and focus goes to that step's
// section (the browser's own without scripts, `CheckoutStepFocus` after a navigation by the router).
// The summary is beside the steps as in M3's layout; the stepper is left out, the sections say where
// the shopper is. A server component but for the focus.
import { cn } from "@shopblok/ui/lib/utils";
import { AddressCard } from "@shopblok/ui/molecules/address-card";
import { CheckoutSteps } from "@shopblok/ui/organisms/checkout-steps";
import { CheckIcon } from "lucide-react";
import {
  CheckoutFormError,
  CheckoutRoot,
  ContactStep,
  DeliveryStep,
  PaymentLine,
  paymentLineCopy,
  PlaceOrderForm,
  ReviewEditLink,
  ShippingMethodLine,
  checkoutIds,
  type CheckoutStepKind,
  type CheckoutTemplateProps,
} from "./parts";
import { CheckoutStepFocus } from "./step-focus";

function CheckoutOnePage(props: CheckoutTemplateProps) {
  const {
    checkout,
    step,
    done,
    copy,
    locale,
    now,
    action,
    errors = {},
    prefetch,
    mainId = "main",
    as,
    className,
  } = props;
  const ids = checkoutIds(mainId);
  const words = copy.page;
  const steps = checkout.steps.steps;
  const currentIndex = steps.findIndex((each) => each.id === step.kind);
  const stepProps = { copy, locale, now, action, errors, prefetch, ids, slots: props.slots };
  return (
    <CheckoutRoot variant="one-page" step={step.kind} mainId={mainId} as={as} className={className}>
      <CheckoutSteps
        {...checkout}
        copy={copy.frame}
        locale={locale}
        prefetch={prefetch}
        stepper={false}
        section={false}
      >
        <ol role="list" data-slot="checkout-one-page" className="flex min-w-0 flex-col gap-4">
          {steps.map((each, index) => {
            const kind = each.id as CheckoutStepKind;
            const state =
              index < currentIndex ? "done" : index === currentIndex ? "current" : "later";
            const titleId = `${ids.step(kind)}-title`;
            return (
              <li key={kind} className="min-w-0">
                <section
                  id={ids.step(kind)}
                  tabIndex={-1}
                  aria-labelledby={titleId}
                  aria-current={state === "current" ? "step" : undefined}
                  data-slot="checkout-one-page-step"
                  data-state={state}
                  className={cn(
                    "flex min-w-0 scroll-mt-4 flex-col gap-4 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-6",
                    state === "later" && "bg-muted/30 ring-border",
                    state === "current" &&
                      "ring-primary/30 [&_[data-slot=checkout-contact]]:bg-transparent [&_[data-slot=checkout-contact]]:p-0 [&_[data-slot=checkout-contact]]:ring-0 [&_[data-slot=checkout-no-delivery]]:bg-transparent [&_[data-slot=checkout-no-delivery]]:p-0 [&_[data-slot=checkout-no-delivery]]:ring-0 [&_[data-slot=checkout-shipping]]:bg-transparent [&_[data-slot=checkout-shipping]]:p-0 [&_[data-slot=checkout-shipping]]:ring-0 [&_[data-slot=payment-step-panel]]:bg-transparent [&_[data-slot=payment-step-panel]]:p-0 [&_[data-slot=payment-step-panel]]:ring-0",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums",
                        state === "done" && "bg-primary text-primary-foreground",
                        state === "current" &&
                          "bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-background",
                        state === "later" && "border border-border bg-background text-muted-foreground",
                      )}
                    >
                      {state === "done" ? <CheckIcon className="size-3.5" /> : index + 1}
                    </span>
                    <h2
                      id={titleId}
                      className={cn(
                        "min-w-0 flex-1 text-base leading-snug font-semibold tracking-tight wrap-anywhere",
                        state === "later" && "text-muted-foreground",
                      )}
                    >
                      {each.label}
                    </h2>
                    {state === "done" ? (
                      <ReviewEditLink
                        href={editHref(done, kind)}
                        title={each.label}
                        edit={{ label: words.review.edit, name: words.review.editLabel }}
                        locale={locale}
                        prefetch={prefetch}
                        slot="checkout-one-page-edit"
                      />
                    ) : null}
                  </div>
                  {state === "done" ? (
                    <DoneSummary kind={kind} props={props} />
                  ) : state === "current" ? (
                    <div className="flex min-w-0 flex-col gap-4 border-t border-border pt-4">
                      <CheckoutStepFocus
                        id={ids.step(kind)}
                        token={`${kind}:${JSON.stringify(errors)}`}
                      />
                      <CheckoutFormError
                        error={errors.form}
                        retryAfter={errors.retryAfter}
                        words={words}
                        locale={locale}
                      />
                      {step.kind === "contact" ? (
                        <ContactStep step={step} {...stepProps} />
                      ) : step.kind === "delivery" ? (
                        <DeliveryStep step={step} {...stepProps} />
                      ) : (
                        <div data-slot="checkout-review" className="flex min-w-0 flex-col gap-4">
                          <PlaceOrderForm
                            copy={copy}
                            action={action}
                            island={props.slots?.placeOrder}
                          />
                        </div>
                      )}
                    </div>
                  ) : null}
                </section>
              </li>
            );
          })}
        </ol>
      </CheckoutSteps>
    </CheckoutRoot>
  );
}

/** Where a finished step's "Edit" goes: the step, opened at its anchor. */
function editHref(done: CheckoutTemplateProps["done"], kind: CheckoutStepKind): string {
  if (kind === "contact") return done?.contact?.editHref ?? "#";
  if (kind === "delivery") return done?.delivery?.editHref ?? "#";
  return "#";
}

/** What a finished step chose: the e-mail and the address, or the delivery and the payment. */
function DoneSummary({ kind, props }: { kind: CheckoutStepKind; props: CheckoutTemplateProps }) {
  const { done, copy, locale } = props;
  const words = copy.page.review;
  const term = "text-xs leading-snug font-medium tracking-wide text-muted-foreground uppercase";
  const detail = "min-w-0 text-sm leading-snug";
  if (kind === "contact" && done?.contact !== undefined)
    return (
      <dl
        data-slot="checkout-one-page-done"
        className="grid min-w-0 gap-4 border-t border-border pt-4 sm:grid-cols-2"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={term}>{words.contact}</dt>
          <dd className={cn(detail, "wrap-anywhere")}>{done.contact.email}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={term}>{words.shipping}</dt>
          <dd className={detail}>
            <AddressCard
              address={done.contact.shippingAddress}
              copy={copy.addressCard}
              locale={locale}
              className="border-0 bg-transparent p-0"
            />
          </dd>
        </div>
      </dl>
    );
  if (kind === "delivery" && done?.delivery !== undefined)
    return (
      <dl
        data-slot="checkout-one-page-done"
        className="grid min-w-0 gap-4 border-t border-border pt-4 sm:grid-cols-2"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={term}>{words.delivery}</dt>
          <dd className={detail}>
            <ShippingMethodLine
              method={done.delivery.shippingMethod}
              free={copy.shipping.free}
              locale={locale}
            />
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className={term}>{words.payment}</dt>
          <dd className={detail}>
            <PaymentLine
              payment={done.delivery.payment}
              copy={paymentLineCopy(props.copy)}
              locale={props.locale}
            />
          </dd>
        </div>
      </dl>
    );
  return null;
}

export { CheckoutOnePage };
