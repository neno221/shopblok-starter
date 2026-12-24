// Ours (T33, SETUP.md "Discovery and site-wide molecules (T33)"). The newsletter signup: a heading
// and a line on what the shopper gets, one email field (labelled, `type="email"`,
// `autocomplete="email"`, required), the consent sentence with a link to the privacy page, and the
// submit button. A plain `<form>` (D48, SPEC §8.4): `action` is what a `<form action>` takes (M3's
// server action, or a URL, which is posted), and the browser validates the address natively, so it
// works before any JavaScript. The four states are a prop: `sending` keeps the button in place and
// named ("Subscribing…") but makes it `type="button"` and `aria-disabled` (Base UI's
// `focusableWhenDisabled`, as ProductCard's quick add does), and puts a disabled submit button first
// in the form, because a form with one text field also submits on Enter and a type="button" alone
// would not stop that; `done` and `error` are text in a `role="status"` region that is always in the
// page, so a change is announced politely (WCAG 4.1.3). The error is also tied to the field
// (`aria-invalid`, `aria-describedby`) and the address is kept: it is the contract's `email`, the
// field's `defaultValue`. The link inside the consent sentence: `formatMessage` returns text, so the
// sentence is one ICU message with a `{privacy}` argument, cut at a slot character that stands in
// for it (as PriceBlock cuts "From {price}"), and the link's own text is another message; a
// language puts the link wherever its sentence needs it. The browser scrolls a long address inside
// the field instead of wrapping it, so the field says so (`data-truncate`, as the Select does). The
// layout is a container query, so the
// field and the button sit on one row when the form is wide, wherever it is placed; it needs a width
// of its own (a block or a flex column, not a shrink-wrapped box). When the shop refuses the
// address with no fault in it (M7, T108: a rate limit, with how many minutes to wait, or a
// Turnstile check that did not pass), an alert says why (`refusal`, `role="alert"`) and the field
// is not marked; with Turnstile on, the shop's widget sits under the consent sentence (`challenge`). A
// server component: it only formats, and the sending state is the caller's (`useActionState` in M3's
// wrapper).
import type { Messages } from "@shopblok/i18n";
import { formatMessage } from "@shopblok/i18n/format";
import type { NewsletterSignup } from "@shopblok/registry/contracts";
import { Button } from "@shopblok/ui/atoms/button";
import { Link } from "@shopblok/ui/atoms/link";
import { Spinner } from "@shopblok/ui/atoms/spinner";
import { VisuallyHidden } from "@shopblok/ui/atoms/visually-hidden";
import { minutesToWait, type FormRefusal } from "@shopblok/ui/lib/refusal";
import { cn } from "@shopblok/ui/lib/utils";
import { SyncedInput } from "@shopblok/ui/molecules/synced-input";
import { Field, FieldDescription, FieldLabel } from "@shopblok/ui/primitives/field";
import { CheckIcon, CircleAlertIcon } from "lucide-react";
import { useId } from "react";
import type * as React from "react";

type NewsletterStatus = "idle" | "sending" | "done" | "error";

type HeadingLevel = 2 | 3 | 4 | 5 | 6;

type NewsletterFormProps = Omit<
  React.ComponentProps<"form">,
  "children" | "action" | "method" | "aria-labelledby"
> & {
  /** The address typed so far and the privacy page. */
  newsletter: NewsletterSignup;
  /** The wording, from the catalog's `molecules.newsletterForm`. */
  copy: Messages["molecules"]["newsletterForm"];
  /** A BCP 47 tag such as `el-CY`: the market's `<html lang>`. */
  locale: string;
  /**
   * What `<form action>` takes: M3's server action, or a URL (the form is then posted). Without
   * one the form submits to the page it is on.
   */
  action?: React.ComponentProps<"form">["action"];
  /** Where the signup is. `sending` blocks a second submit; `done` and `error` say so in text. */
  status?: NewsletterStatus;
  /** The level of the form's heading in the page's outline. */
  headingLevel?: HeadingLevel;
  /** The email field's `name`: the form's own field (T67's newsletter form posts the editor's name). */
  fieldName?: string;
  /** Hidden inputs the shop posts with the address (T67: the spam trap), first in the form. */
  hiddenFields?: React.ReactNode;
  /** With `error`: why the shop refused the address when it is not at fault (M7 D142, D143). */
  refusal?: FormRefusal;
  /** The shop's Turnstile widget (M7 D143), under the consent sentence; only when its keys are set. */
  challenge?: React.ReactNode;
  /**
   * The privacy link's `prefetch` (next/link). Unset, Next prefetches the page's shell in a
   * production build; the design system passes `false` because its pages do not exist before M3.
   */
  prefetch?: boolean | null;
};

// `Link` takes whatever `next/link` takes, which an app with typed routes narrows to its own
// routes. The privacy page's `href` is a string the app built, so the cast follows the app's type.
type LinkHref = React.ComponentProps<typeof Link>["href"];

// A private-use character no message contains, standing in for the link while the sentence is formatted.
const LINK_SLOT = "";

function NewsletterForm({
  newsletter,
  copy,
  locale,
  action,
  status = "idle",
  headingLevel = 3,
  fieldName = "email",
  hiddenFields,
  refusal,
  challenge,
  prefetch,
  className,
  ...props
}: NewsletterFormProps) {
  const id = useId();
  const headingId = `${id}-heading`;
  const emailId = `${id}-email`;
  const errorId = `${id}-error`;
  const Heading = `h${headingLevel}` as const;
  const sending = status === "sending";
  const failed = status === "error";
  // A refusal is not the address's fault: the field is not marked then.
  const blamed = failed && refusal === undefined;
  const [before = "", after = ""] = formatMessage(
    copy.consent,
    { privacy: LINK_SLOT },
    locale,
  ).split(LINK_SLOT);
  return (
    <form
      data-slot="newsletter-form"
      data-status={status}
      action={action}
      // POST unless React owns the submission (a function): a GET would put the email in the URL,
      // and so in history, logs and Referer headers (PR 55 review), also with no `action` at all.
      method={typeof action === "function" ? undefined : "post"}
      aria-labelledby={headingId}
      className={cn("@container flex w-full min-w-0 flex-col gap-4", className)}
      {...props}
    >
      {/* Enter in the one text field submits a form with no submit button; a disabled default
          button stops it while a signup is on its way. Hidden, so nobody meets it. */}
      {sending ? <button type="submit" disabled hidden tabIndex={-1} aria-hidden="true" /> : null}
      {hiddenFields}
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          id={headingId}
          data-slot="newsletter-form-title"
          className="text-base leading-snug font-semibold tracking-tight wrap-break-word"
        >
          {copy.title}
        </Heading>
        <p className="text-sm leading-snug wrap-break-word text-muted-foreground">
          {copy.description}
        </p>
      </div>
      <Field>
        <FieldLabel htmlFor={emailId}>{copy.emailLabel}</FieldLabel>
        <div className="flex flex-col gap-2 @md:flex-row @md:items-start">
          <SyncedInput
            id={emailId}
            name={fieldName}
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            readOnly={sending}
            defaultValue={newsletter.email}
            data-truncate=""
            aria-invalid={blamed ? true : undefined}
            aria-describedby={blamed ? errorId : undefined}
            className="@md:flex-1"
          />
          <Button
            type={sending ? "button" : "submit"}
            disabled={sending}
            focusableWhenDisabled={sending}
            aria-busy={sending ? true : undefined}
            className="w-full aria-disabled:pointer-events-none aria-disabled:opacity-50 @md:w-auto @md:shrink-0"
          >
            {sending ? <Spinner aria-hidden="true" label={copy.sending} /> : null}
            <span data-slot="newsletter-form-submit-label">
              {sending ? copy.sending : copy.submit}
            </span>
          </Button>
        </div>
        <FieldDescription data-slot="newsletter-form-consent" className="wrap-break-word">
          {before}
          <Link href={newsletter.privacyHref as LinkHref} prefetch={prefetch}>
            {copy.privacyLink}
          </Link>
          {after}
        </FieldDescription>
      </Field>
      {challenge}
      <div role="status" aria-live="polite" data-slot="newsletter-form-status">
        {sending ? <VisuallyHidden>{copy.sending}</VisuallyHidden> : null}
        {status === "done" ? (
          <p className="flex items-start gap-2 text-sm leading-snug">
            <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            <span className="min-w-0 wrap-break-word">{copy.done}</span>
          </p>
        ) : null}
        {blamed ? (
          <p id={errorId} className="flex items-start gap-2 text-sm leading-snug text-destructive">
            <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 wrap-break-word">{copy.error}</span>
          </p>
        ) : null}
      </div>
      {failed && refusal !== undefined ? (
        <p
          role="alert"
          data-slot="newsletter-form-refusal"
          className="flex items-start gap-2 text-sm leading-snug text-destructive"
        >
          <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 wrap-break-word">
            {refusal.kind === "too-many"
              ? formatMessage(copy.tooMany, { minutes: minutesToWait(refusal.retryAfter) }, locale)
              : copy.challenge}
          </span>
        </p>
      ) : null}
    </form>
  );
}

export { NewsletterForm };
export type { NewsletterFormProps, NewsletterStatus };
