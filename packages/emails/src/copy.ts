import { paragraphs, richTextHasText } from "./rich-text";
import type { EmailCopy } from "./types";

// An e-mail's copy from its stored template (D84, D121), the one rule for both apps: the backend
// (Medusa's e-mails, `lib/email-copy.ts`) and the storefront (Payload's own e-mails,
// `payload/send-email.ts`) each read Payload their own way and hand the result here.

/** The seed's English for a type: built-in fallback copy (and field fallback for English templates). */
export type EnglishCopy = {
  subject: string;
  preheader: string;
  heading: string;
  body: readonly string[];
  cta: string;
};

/** A template as Payload answers it, in one language; a field it has none for is missing. */
export type StoredCopy = Partial<
  Record<"subject" | "preheader" | "heading" | "cta" | "body", unknown>
>;

export type CopyFromTemplate = {
  /** The copy as written: `{{variables}}` not filled in, the body as rich text. */
  copy: EmailCopy;
  /** `language` when Payload has a complete template in it (or a subject for English), else `en`. */
  language: string;
  source: "payload" | "built-in";
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

const baseLanguage = (language: string): string => language.toLowerCase().split(/[-_]/)[0] ?? "";

const builtIn = (english: EnglishCopy): CopyFromTemplate => ({
  copy: {
    subject: english.subject,
    preheader: english.preheader,
    heading: english.heading,
    body: paragraphs(english.body),
    cta: english.cta,
  },
  language: "en",
  source: "built-in",
});

/**
 * `stored` (a type's template in `language`, or nothing) with a consistent language across every
 * field so `<html lang>` and `dir` always match the text (LOG-19).
 *
 * - For non-English locales, all four required fields (`subject`, `heading`, `body`, `cta`) must
 *   be populated in `stored`; an optional blank `preheader` stays empty rather than mixing in
 *   English. If any required field is missing, the entire e-mail falls back to `english` with
 *   `language: "en"` and `source: "built-in"`.
 * - For English (`en`, `en-*`), a stored template with a `subject` fills any empty fields from
 *   `english` (same language) while a template without a `subject` falls back wholly to `english`.
 */
export function copyFromTemplate(
  stored: StoredCopy | null | undefined,
  english: EnglishCopy,
  language: string,
): CopyFromTemplate {
  const subject = text(stored?.subject);
  if (subject === undefined) return builtIn(english);
  const preheader = text(stored?.preheader);
  const heading = text(stored?.heading);
  const body = richTextHasText(stored?.body) ? stored.body : undefined;
  const cta = text(stored?.cta);
  if (baseLanguage(language) === "en") {
    return {
      copy: {
        subject,
        preheader: preheader ?? english.preheader,
        heading: heading ?? english.heading,
        body: body ?? paragraphs(english.body),
        cta: cta ?? english.cta,
      },
      language,
      source: "payload",
    };
  }
  if (heading === undefined || body === undefined || cta === undefined) {
    return builtIn(english);
  }
  return {
    copy: {
      subject,
      preheader: preheader ?? "",
      heading,
      body,
      cta,
    },
    language,
    source: "payload",
  };
}
