import { paragraphs, richTextHasText } from "./rich-text";
import type { EmailCopy, EmailCopyField } from "./types";

// An e-mail's copy from its stored template (D84, D121), the one rule for both apps: the backend
// (Medusa's e-mails, `lib/email-copy.ts`) and the storefront (Payload's own e-mails,
// `payload/send-email.ts`) each read Payload their own way and hand the result here.

/** The seed's English for a type: what every field Payload leaves empty falls back to. */
export type EnglishCopy = {
  subject: string;
  preheader: string;
  heading: string;
  body: readonly string[];
  cta: string;
};

/** A template as Payload answers it, in one language; a field it has none for is missing. */
export type StoredCopy = Partial<Record<EmailCopyField, unknown>>;

export type CopyFromTemplate = {
  /** The copy as written: `{{variables}}` not filled in, the body as rich text. */
  copy: EmailCopy;
  /** `language` when Payload has the subject in it, else `en` (the English filled in). */
  language: string;
  source: "payload" | "built-in";
};

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * `stored` (a type's template in `language`, or nothing) with each empty field the seed's English;
 * the body only when its rich text has text. The copy counts as Payload's, in `language`, when
 * Payload has its subject.
 */
export function copyFromTemplate(
  stored: StoredCopy | null | undefined,
  english: EnglishCopy,
  language: string,
): CopyFromTemplate {
  const subject = text(stored?.subject);
  const preheader = text(stored?.preheader);
  const heading = text(stored?.heading);
  const body = stored?.body;
  const hasBody = richTextHasText(body);
  const cta = text(stored?.cta);
  const fromPayload = subject !== undefined;
  const baseLang = language.toLowerCase().split(/[-_]/)[0] ?? "";
  const fallbackFields: EmailCopyField[] = [];
  if (fromPayload && baseLang !== "en") {
    if (preheader === undefined) fallbackFields.push("preheader");
    if (heading === undefined) fallbackFields.push("heading");
    if (!hasBody) fallbackFields.push("body");
    if (cta === undefined) fallbackFields.push("cta");
  }
  return {
    copy: {
      subject: subject ?? english.subject,
      preheader: preheader ?? english.preheader,
      heading: heading ?? english.heading,
      body: hasBody ? body : paragraphs(english.body),
      cta: cta ?? english.cta,
      ...(fallbackFields.length > 0 ? { fallbackFields } : {}),
    },
    language: fromPayload ? language : "en",
    source: fromPayload ? "payload" : "built-in",
  };
}
