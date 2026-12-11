import defaultsJson from "./defaults.json" with { type: "json" };
import { EMAIL_TYPES, EMAIL_VARIABLES, type EmailType } from "./types";

/**
 * Built-in default copy for every e-mail type across the seeded languages (`en`, `el`, `de`, `fr`)
 * (M6 D121, M9 T139 ARCH-02). Owned by `@shopblok/emails/defaults` so Payload's seed, storefront
 * runtime fallbacks, and the backend's built-in English fallback share one production source of
 * truth with zero dependency on `@shopblok/fixtures`.
 */
export type DefaultEmailCopy = {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  cta: string;
};

/** Default copy for every e-mail type in each seeded language (`en`, `el`, `de`, `fr`). */
export const DEFAULT_EMAIL_TEMPLATES = defaultsJson.templates as Record<
  EmailType,
  Record<string, DefaultEmailCopy>
>;

/** Built-in English fallback copy for every e-mail type, used when Payload cannot answer. */
export const BUILT_IN_EMAIL_COPY: Readonly<Record<EmailType, DefaultEmailCopy>> =
  Object.fromEntries(
    EMAIL_TYPES.map((type) => {
      const english = DEFAULT_EMAIL_TEMPLATES[type]?.["en"];
      if (english === undefined) {
        throw new Error(`@shopblok/emails/defaults: missing built-in English copy for "${type}".`);
      }
      return [type, english];
    }),
  ) as Record<EmailType, DefaultEmailCopy>;

/** Allowed `{{variables}}` per e-mail type (matches `EMAIL_VARIABLES` in `@shopblok/emails`). */
export const DEFAULT_EMAIL_VARIABLES: Readonly<Record<EmailType, readonly string[]>> =
  defaultsJson.variables as Record<EmailType, readonly string[]>;

export { EMAIL_TYPES, EMAIL_VARIABLES, type EmailType };
