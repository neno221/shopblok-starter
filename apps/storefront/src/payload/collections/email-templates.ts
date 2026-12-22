import { EMAIL_VARIABLES as DEFAULT_EMAIL_VARIABLES } from "@shopblok/emails";
import type {
  CollectionBeforeChangeHook,
  CollectionConfig,
  PayloadRequest,
  RichTextFieldValidation,
  TextFieldSingleValidation,
} from "payload";
import { richText, text } from "payload/shared";
import { isAdmin, isStaff, staffOrMedusaSync } from "../access/roles";
import { emailEditor } from "../fields/section-editor";
import { seedKey } from "../fields/seed-key";
import { keepRefusalReason } from "../hooks/keep-refusal-reason";
import { keepingRequest } from "../keeping-request";

/**
 * The e-mails whose copy Payload holds (D84, D122): M3's three and T99's order, account, newsletter
 * and form e-mails, the types `@shopblok/emails` lays out.
 */
export const EMAIL_TYPES = [
  "verify-email",
  "password-reset",
  "order-transfer",
  "order-placed",
  "order-shipped",
  "order-canceled",
  "return-requested",
  "refund-issued",
  "welcome",
  "admin-invite",
  "newsletter-confirm",
  "form-message",
] as const;
export type EmailType = (typeof EMAIL_TYPES)[number];

/** The `{{variables}}` each type's copy may use; the backend fills them (`email-copy.ts`). */
export const EMAIL_VARIABLES: Record<EmailType, readonly string[]> = DEFAULT_EMAIL_VARIABLES;

const EMAIL_TYPE_SET: ReadonlySet<string> = new Set(EMAIL_TYPES);
const ORIGINAL_TYPE_BY_ID = "shopblokEmailTemplateTypeById";

const isEmailType = (value: unknown): value is EmailType =>
  typeof value === "string" && EMAIL_TYPE_SET.has(value);

const typeFromDoc = (doc: unknown): EmailType | undefined => {
  const value = (doc as { type?: unknown } | undefined)?.type;
  return isEmailType(value) ? value : undefined;
};

function rememberType(req: PayloadRequest | undefined, id: unknown, type: EmailType): void {
  if (id === undefined || id === null || !req?.context) return;
  const byId = (req.context[ORIGINAL_TYPE_BY_ID] ??= Object.create(null)) as Record<
    string,
    EmailType
  >;
  byId[String(id)] = type;
}

function rememberedType(req: PayloadRequest | undefined, id: unknown): EmailType | undefined {
  if (id === undefined || id === null || !req?.context) return undefined;
  const byId = req.context[ORIGINAL_TYPE_BY_ID] as Record<string, EmailType> | undefined;
  return byId && Object.hasOwn(byId, String(id)) ? byId[String(id)] : undefined;
}

/** Stashes `originalDoc.type` on `req.context` before field validators run on partial `PATCH`. */
const stashOriginalType: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const type = typeFromDoc(originalDoc);
  const id = (originalDoc as { id?: unknown } | undefined)?.id;
  if (type !== undefined) rememberType(req, id, type);
  return data;
};

async function loadPersistedType(
  req: PayloadRequest | undefined,
  id: unknown,
): Promise<EmailType | undefined> {
  if (id === undefined || id === null || typeof req?.payload?.findByID !== "function") {
    return undefined;
  }
  // Remembered on the request itself: what the callback's copy holds is lost with it.
  return keepingRequest(req, (req) =>
    req.payload.findByID({
      collection: "email-templates",
      id: id as string | number,
      depth: 0,
      select: { type: true },
      overrideAccess: true,
      req,
    }),
  ).then(
    (doc) => {
      const persisted = typeFromDoc(doc);
      if (persisted !== undefined) rememberType(req, id, persisted);
      return persisted;
    },
    () => undefined,
  );
}

/** Matches any double-braced placeholder `{{...}}` so typos/unknown names are caught before save. */
const DOUBLE_BRACES = /\{\{([^{}]*)\}\}/g;

function unknownVariablesIn(textValue: string, allowed: readonly string[]): string[] {
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const match of textValue.matchAll(DOUBLE_BRACES)) {
    const raw = (match[1] ?? "").trim();
    if (!allowed.includes(raw)) {
      const display = `{{${raw}}}`;
      if (!seen.has(display)) {
        seen.add(display);
        unknown.push(display);
      }
    }
  }
  return unknown;
}

function collectRichTextStrings(node: unknown, out: string[]): void {
  if (typeof node !== "object" || node === null) return;
  if (Array.isArray(node)) {
    for (const item of node) collectRichTextStrings(item, out);
    return;
  }
  const record = node as Record<string, unknown>;
  if (record["type"] === "text" && typeof record["text"] === "string") {
    out.push(record["text"]);
  }
  if ("root" in record) collectRichTextStrings(record["root"], out);
  if (Array.isArray(record["children"])) collectRichTextStrings(record["children"], out);
}

/**
 * Checks every `{{...}}` placeholder in plain text or a Lexical rich-text document against
 * `EMAIL_VARIABLES[type]` (M9 T138, GAP-04). Returns `null` when every placeholder is allowed,
 * or a human-readable refusal reason naming the unknown placeholder(s) and the allowed list.
 */
export function emailVariablesProblem(value: unknown, type: EmailType): string | null {
  const allowed = EMAIL_VARIABLES[type];
  const texts: string[] = [];
  if (typeof value === "string") {
    texts.push(value);
  } else {
    collectRichTextStrings(value, texts);
  }
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const segment of texts) {
    for (const item of unknownVariablesIn(segment, allowed)) {
      if (!seen.has(item)) {
        seen.add(item);
        unknown.push(item);
      }
    }
  }
  if (unknown.length === 0) return null;
  const allowedList = allowed.map((name) => `{{${name}}}`).join(", ");
  return `Unknown e-mail variable ${unknown.join(", ")} for "${type}". Allowed: ${allowedList}.`;
}

/** Validates text fields (`subject`, `preheader`, `heading`, `cta`) on `email-templates`. */
export const validateEmailText: TextFieldSingleValidation = (value, options) => {
  const base = text(value, options);
  if (base !== true) return base;
  if (typeof value !== "string" || value === "") return true;
  const known =
    typeFromDoc(options.data) ??
    typeFromDoc(options.siblingData) ??
    rememberedType(options.req, options.id);
  if (known !== undefined) return emailVariablesProblem(value, known) ?? true;
  if (
    options.id !== undefined &&
    options.id !== null &&
    typeof options.req?.payload?.findByID === "function"
  ) {
    return loadPersistedType(options.req, options.id).then((persisted) =>
      persisted === undefined ? true : (emailVariablesProblem(value, persisted) ?? true),
    );
  }
  return true;
};

/** Validates the Lexical `body` field on `email-templates` after Payload's own richText check. */
export const validateEmailRichText: RichTextFieldValidation = async (value, options) => {
  if (options?.editor && typeof options.editor !== "function") {
    const base = await richText(value, options);
    if (base !== true) return base;
  }
  const known =
    typeFromDoc(options?.data) ??
    typeFromDoc(options?.siblingData) ??
    rememberedType(options?.req, options?.id) ??
    (await loadPersistedType(options?.req, options?.id));
  return known === undefined ? true : (emailVariablesProblem(value, known) ?? true);
};

const LABELS: Record<EmailType, string> = {
  "verify-email": "Verify the e-mail address",
  "password-reset": "Password reset",
  "order-transfer": "Order transfer to an account",
  "order-placed": "Order placed",
  "order-shipped": "Order shipped",
  "order-canceled": "Order canceled",
  "return-requested": "Return requested",
  "refund-issued": "Refund issued",
  welcome: "Welcome (after the address is verified)",
  "admin-invite": "Medusa Admin invite (English)",
  "newsletter-confirm": "Newsletter: confirm the subscription",
  "form-message": "A form's e-mail to the shop",
};

const variablesHelp = EMAIL_TYPES.map(
  (type) => `${LABELS[type]}: ${EMAIL_VARIABLES[type].map((name) => `{{${name}}}`).join(", ")}`,
).join(". ");

/**
 * The copy of the e-mails the backend sends (D84, SPEC §6.2): one document per type, every text in
 * each language. The backend reads it as the `medusa-sync` integration, keeps it 5 minutes, and
 * falls back to its built-in English when Payload does not answer; nothing is revalidated, so an
 * edit reaches the next e-mail within those 5 minutes. The link itself is not in the copy: the
 * backend adds it, and `cta` is its label. The body goes out as HTML in `packages/emails`'
 * layouts with a plain-text part beside it (M6 T98; plain text only before M6). The newsletter's and
 * the forms' e-mails are Payload's own (T99): the storefront reads their copy here directly.
 */
export const EmailTemplates: CollectionConfig = {
  slug: "email-templates",
  labels: { singular: "E-mail template", plural: "E-mail templates" },
  admin: {
    group: "Settings",
    useAsTitle: "subject",
    defaultColumns: ["type", "subject", "updatedAt"],
    description: `Variables in double braces are filled in when the e-mail is sent; unknown variables are refused on save. ${variablesHelp}.`,
  },
  access: {
    read: staffOrMedusaSync,
    // One document per type: the seed creates them, and a type is code (the backend sends it).
    create: isAdmin,
    update: isStaff,
    delete: isAdmin,
  },
  hooks: {
    beforeChange: [stashOriginalType],
    afterError: [keepRefusalReason],
  },
  fields: [
    {
      name: "type",
      type: "select",
      required: true,
      unique: true,
      index: true,
      options: EMAIL_TYPES.map((value) => ({ value, label: LABELS[value] })),
      access: { update: () => false },
      admin: { position: "sidebar" },
    },
    {
      name: "subject",
      type: "text",
      localized: true,
      required: true,
      validate: validateEmailText,
    },
    {
      name: "preheader",
      type: "text",
      localized: true,
      validate: validateEmailText,
      admin: { description: "The line inboxes show after the subject." },
    },
    {
      name: "heading",
      type: "text",
      localized: true,
      required: true,
      validate: validateEmailText,
    },
    {
      name: "body",
      type: "richText",
      localized: true,
      required: true,
      editor: emailEditor,
      validate: validateEmailRichText,
    },
    {
      name: "cta",
      label: "Button label",
      type: "text",
      localized: true,
      required: true,
      validate: validateEmailText,
      admin: { description: "The link's label; the link itself is added when the e-mail is sent." },
    },
    seedKey(),
  ],
};
