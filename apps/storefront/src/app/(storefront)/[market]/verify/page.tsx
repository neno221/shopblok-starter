import { AuthTemplate, authCopy } from "@shopblok/ui/templates/auth";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getMessages } from "next-intl/server";
import { cache } from "react";
import { sendVerificationAgain, signIn } from "../../../../lib/actions/auth";
import { authErrorsOf, authPageContext, param } from "../../../../lib/auth-page";
import { readFlash } from "../../../../lib/flash";
import { confirmVerification, pendingVerification } from "../../../../lib/medusa/customer";
import { MedusaRequestError } from "../../../../lib/medusa/sdk";
import { SHELL_PREFETCH } from "../../../../lib/site";

// D64 (T53): the e-mail's verification. With `?code=` (the link T44's subscriber e-mails) the page
// only confirms the code and draws the sign-in with the address filled in and "verified, sign in":
// the link is a cross-site navigation, on which the `strict` pending cookie does not arrive, and
// the page holds no password, so the account is created by that sign-in (`completeLogin`). A code
// Medusa refuses is a link that no longer works. Without a code it is the e-mail to check, for the
// address this browser waits on, with "send a new link" (the token the login left in the pending
// cookie, never one from the form); with none, the sign-in. Dynamic and blocking; `noindex`.

export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type VerificationOutcome =
  { kind: "ok"; email: string } | { kind: "expired" } | { kind: "too-many"; retryAfter: number };

const verifyCode = cache(async (code: string): Promise<VerificationOutcome> => {
  try {
    const email = await confirmVerification(code);
    return email === null ? { kind: "expired" } : { kind: "ok", email };
  } catch (error) {
    if (!(error instanceof MedusaRequestError) || error.status !== 429) throw error;
    return { kind: "too-many", retryAfter: error.retryAfter ?? 60 };
  }
});

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [query, messages] = await Promise.all([searchParams, getMessages()]);
  const auth = messages.templates.auth;
  const code = param(query.code);
  let title = auth.checkEmail.title;
  if (code !== undefined && code !== "" && code.length <= 512) {
    const outcome = await verifyCode(code);
    title =
      outcome.kind === "expired"
        ? auth.linkExpired.title
        : `${auth.checkEmail.title} · ${auth.login.title}`;
  }
  return { title, robots: { index: false, follow: false } };
}

export default async function VerifyPage({ searchParams }: Props) {
  const [query, page] = await Promise.all([searchParams, authPageContext()]);
  const { market, messages, hrefs } = page;
  const shared = { copy: authCopy(messages), locale: market.htmlLang, prefetch: SHELL_PREFETCH };
  const code = param(query.code);
  if (code !== undefined && code !== "" && code.length <= 512) {
    const outcome = await verifyCode(code);
    if (outcome.kind === "too-many") {
      // M7 D142: over Medusa's limit on confirmations, the sign-in says how long to wait; the link
      // still works after that.
      return (
        <AuthTemplate
          variant="default"
          screen={{
            kind: "login",
            email: "",
            registerHref: hrefs.register,
            forgotHref: hrefs.forgot,
          }}
          action={signIn.bind(null, market.key)}
          errors={{ form: "too-many", retryAfter: outcome.retryAfter }}
          {...shared}
        />
      );
    }
    if (outcome.kind === "expired")
      return (
        <AuthTemplate
          variant="default"
          screen={{ kind: "link-expired", link: "verify", restartHref: hrefs.login }}
          {...shared}
        />
      );
    return (
      <AuthTemplate
        variant="default"
        screen={{
          kind: "login",
          email: outcome.email,
          notice: "verified",
          registerHref: hrefs.register,
          forgotHref: hrefs.forgot,
        }}
        action={signIn.bind(null, market.key)}
        {...shared}
      />
    );
  }
  // The wait before another link counts from now: this request's, never a prerender's.
  await connection();
  const pending = await pendingVerification();
  const flash = await readFlash(hrefs.verify, param(query.f));
  if (pending === null)
    return (
      <AuthTemplate
        variant="default"
        screen={{
          kind: "login",
          email: "",
          registerHref: hrefs.register,
          forgotHref: hrefs.forgot,
        }}
        action={signIn.bind(null, market.key)}
        {...shared}
      />
    );
  // M7 D142: over Medusa's limit on new links (5 an hour per e-mail), the screen says how long to
  // wait, as every refusal does, instead of "could not send" (the review of PR 153).
  const tooMany = flash?.form === "too-many";
  return (
    <AuthTemplate
      variant="default"
      screen={{
        kind: "check-email",
        verification: { email: pending.email, resendInSeconds: pending.resendInSeconds },
        loginHref: hrefs.login,
      }}
      resendAction={sendVerificationAgain.bind(null, market.key)}
      verificationStatus={
        tooMany
          ? "sent"
          : flash?.form !== undefined
            ? "error"
            : param(query.resent) === "1"
              ? "resent"
              : "sent"
      }
      errors={tooMany ? authErrorsOf(flash) : {}}
      {...shared}
    />
  );
}
