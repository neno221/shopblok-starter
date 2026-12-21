import "server-only";
import { FORM_LIMITS } from "@shopblok/registry/contracts";
import { z } from "zod";
import { isFormPlaced, readForm } from "../cms/forms";
import { getPayloadClient } from "../cms/payload";
import { answersSchema, HONEYPOT_FIELD, submissionData } from "../forms/fields";
import { getRenderMarketMap } from "../markets/cached-market-map";
import { findMarket } from "../markets/market";
import { consumeLimit } from "../security/rate-limit";
import { requireChallenge, TURNSTILE_FIELD } from "../security/turnstile";
import {
  action,
  ActionError,
  FieldsError,
  FORBIDDEN_KEYS,
  TooManyError,
  toFieldErrors,
  type ActionResult,
} from "./action";
import type { FormState } from "./form-state";

// The forms' server action (D81, SPEC §7.8 and §11): a post to a form built in the admin is checked
// against that form's own fields and stored through the Local API, the only way in, since the
// plugin's REST `create` is closed. In order: Turnstile's token, when its keys are set (M7 D143),
// the form's rate limit (M7 D142: 10 an hour per address and form, kept by Medusa), the spam trap,
// the market, the form (one a visitor can reach), the answers' schema built from its fields (each
// kind, `required`, the size limits), then the submission.

/** The bound part (the market's key, the form's id) and the answers, as `submitForm` hands them. */
export const FormPost = z.object({
  market: z.string().min(1).max(64),
  form: z.string().regex(/^[1-9][0-9]{0,11}$/),
  answers: z.record(z.string(), z.unknown()),
});

/** Whether the post was stored: a bot that filled the spam trap is not, and is told nothing. */
export type FormAnswer = { stored: boolean };

/** Whether the spam trap holds anything: posted twice, it arrives as a list (`formDataToObject`). */
export const filled = (trap: unknown): boolean =>
  Array.isArray(trap) ? trap.some(filled) : typeof trap === "string" && trap.trim() !== "";

/**
 * The form a post names, in the market's language, when a visitor can reach it, with the market
 * and its map (the newsletter's link is built from them); else `null`. Checks `isFormPlaced`
 * before `readForm` (M9 T133, SEC-06) so unplaced/forged IDs never mint `"use cache"` entries.
 */
export async function reachableForm(market: string, form: string, options?: { refresh?: boolean }) {
  const map = await getRenderMarketMap();
  const found = findMarket(map, market);
  if (found === undefined) return null;
  const reader = { market: found, draft: false };
  const formId = Number(form);
  if (!(await isFormPlaced(reader, formId, options))) return null;
  const read = await readForm(reader, formId);
  return read !== null ? { form: read, market: found, map } : null;
}

/** The form a post names, in the market's language, when a visitor can reach it; else `null`. */
async function placedForm(market: string, form: string, options?: { refresh?: boolean }) {
  return (await reachableForm(market, form, options))?.form ?? null;
}

export const submitFormAction = action(FormPost, async ({ market, form, answers }) => {
  await requireChallenge(answers[TURNSTILE_FIELD]);
  const limit = await consumeLimit("form", form);
  if (!limit.allowed) throw new TooManyError(limit.retryAfter, "form: over its rate limit");
  // The spam trap next: a bot gets the same "thank you" as a person, whatever else it sent.
  if (filled(answers[HONEYPOT_FIELD])) return { stored: false };
  const reached = await reachableForm(market, form);
  if (reached === null) throw new ActionError("not-found", `form: no form ${form} in "${market}"`);
  const read = reached.form;
  const parsed = answersSchema(read.fields).safeParse(answers);
  if (!parsed.success) throw new FieldsError(toFieldErrors(parsed.error.issues));
  try {
    const payload = await getPayloadClient();
    // bug audit 2026-12-19, H22: form-builder sends the form's e-mails in the submission's
    // `afterChange`, and rendering them reads the copy and the shop's name on other pool
    // connections. Inside the create's transaction each post held one of the pool's 3
    // (`payload/db-env.ts`) while it waited for another, then mailed the built-in English copy.
    // Without a transaction the submission is stored first and holds none. Not `req` on those reads
    // instead: a failed read would then roll the submission back.
    // PR 197 review, item 4: a database error between the submission's row and its answers leaves a
    // row without answers, which is rare and better than lost posts.
    await payload.create({
      collection: "form-submissions",
      data: { form: read.id, submissionData: submissionData(read.fields, parsed.data) },
      depth: 0,
      // REST `create` is closed to everyone (`payload/forms.ts`); this action is the way in.
      overrideAccess: true,
      user: null,
      disableTransaction: true,
      // bug audit 2026-12-19, H23: the e-mail uses the subject and message written in the
      // visitor's language, English where there is none.
      locale: reached.market.language as never,
    });
  } catch (error) {
    console.error("form: the submission could not be stored", error);
    throw new ActionError("unavailable", "form: the submission could not be stored");
  }
  return { stored: true };
});

/**
 * The names of the fields a post's form draws, to fill them in again after a refusal: none when the
 * post names no form a visitor can reach.
 */
export async function postedFieldNames(
  bound: Record<string, unknown>,
  options?: { refresh?: boolean },
): Promise<string[]> {
  const parsed = FormPost.pick({ market: true, form: true }).safeParse(bound);
  if (!parsed.success) return [];
  const read = await placedForm(parsed.data.market, parsed.data.form, options).catch(() => null);
  return (read?.fields ?? []).flatMap((field) => (field.kind === "message" ? [] : [field.name]));
}

/**
 * Field names to echo back after a form action result (M9 T133, SEC-06):
 * - skips lookup entirely on success, `not-found`, `challenge`, or invalid bound `{ market, form }`;
 * - uses cached placed-forms only on `too-many` so rate-limited real forms keep typed values while
 *   forged form IDs cannot trigger uncached Payload scans.
 */
export async function postedFieldNamesForResult(
  result: ActionResult<unknown>,
  bound: Record<string, unknown>,
): Promise<string[]> {
  if (result.ok) return [];
  if (result.form === "not-found" || result.form === "challenge") return [];
  if (Object.hasOwn(result.errors, "market") || Object.hasOwn(result.errors, "form")) return [];
  if (result.form === "too-many") return postedFieldNames(bound, { refresh: false });
  return postedFieldNames(bound);
}

/** What a form sent, as text to fill it in again: its own fields only, each cut to a field's most. */
function typedBack(
  answers: Record<string, unknown>,
  names: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) => {
      if (FORBIDDEN_KEYS.has(name) || !Object.hasOwn(answers, name)) return [];
      const value = answers[name];
      return typeof value === "string" ? [[name, value.slice(0, FORM_LIMITS.textarea)]] : [];
    }),
  );
}

/**
 * The action's result as the island's state: `done` for a person and for a bot alike. After a
 * refusal, what was typed in `names`, the form's own fields (`postedFieldNames`).
 */
export function formState(
  result: ActionResult<unknown>,
  answers: Record<string, unknown>,
  names: readonly string[],
): FormState {
  if (result.ok) return { status: "done" };
  return {
    status: "error",
    errors: result.errors,
    values: typedBack(answers, names),
    ...(result.form === undefined ? {} : { form: result.form }),
    ...(result.retryAfter === undefined ? {} : { retryAfter: result.retryAfter }),
  };
}
