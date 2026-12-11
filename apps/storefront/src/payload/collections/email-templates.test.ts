import { EMAIL_TYPES as LAYOUT_TYPES, paragraphs, THEME_TOKENS, theme } from "@shopblok/emails";
import { DEFAULT_EMAIL_TEMPLATES, DEFAULT_EMAIL_VARIABLES } from "@shopblok/emails/defaults";
import { colors } from "@shopblok/ui/tokens";
import type { AccessArgs, Field, FieldAccess, PayloadRequest } from "payload";
import { describe, expect, it, vi } from "vitest";
import { emailEditor } from "../fields/section-editor";
import { keepRefusalReason } from "../hooks/keep-refusal-reason";
import { emailTemplatesSeed } from "../seed/email-templates";
import {
  EMAIL_TYPES,
  EMAIL_VARIABLES,
  EmailTemplates,
  emailVariablesProblem,
  validateEmailRichText,
  validateEmailText,
} from "./email-templates";

// T70 (D84): who may read and change the e-mails' copy, and the seed of M3's three e-mails in the
// seeded markets' four languages. The backend's test reads `@shopblok/emails/defaults` for its
// built-in English and its variables.

const admin = { collection: "users", id: 1, role: "admin" };
const editor = { collection: "users", id: 2, role: "editor" };
const sync = { collection: "integrations", id: 1, role: "medusa-sync" };
const req = (user: unknown) => ({ user }) as PayloadRequest;
const as = (user: unknown) => ({ req: req(user) }) as AccessArgs;

const named = (name: string) =>
  EmailTemplates.fields.find((field: Field) => "name" in field && field.name === name);

describe("email-templates access", () => {
  const access = EmailTemplates.access!;

  it("is read by staff and the Medusa sync, not by visitors", () => {
    expect(access.read!(as(editor))).toBe(true);
    expect(access.read!(as(sync))).toBe(true);
    expect(access.read!(as(null))).toBe(false);
  });

  it("is edited by staff; only admins create or delete, and the sync writes nothing", () => {
    expect(access.update!(as(editor))).toBe(true);
    expect(access.update!(as(sync))).toBe(false);
    expect(access.create!(as(editor))).toBe(false);
    expect(access.create!(as(admin))).toBe(true);
    expect(access.delete!(as(editor))).toBe(false);
    expect(access.create!(as(sync))).toBe(false);
  });

  it("keeps a document's type once it exists", () => {
    const type = named("type");
    const update = type && "access" in type ? type.access?.update : undefined;
    expect(update?.({ req: req(admin) } as Parameters<FieldAccess>[0])).toBe(false);
  });
});

describe("the e-mail templates seed", () => {
  it("has one document per type, in the four seeded languages, with every required field", async () => {
    const documents = await emailTemplatesSeed.documents(undefined as never);
    expect(documents.map((document) => document.shared?.["type"]?.value)).toEqual([...EMAIL_TYPES]);
    for (const document of documents) {
      for (const field of ["subject", "heading", "body", "cta"]) {
        expect(Object.keys(document.localized[field] ?? {}).sort()).toEqual([
          "de",
          "el",
          "en",
          "fr",
        ]);
      }
    }
  });

  it("writes the body as Lexical paragraphs", async () => {
    const [verify] = await emailTemplatesSeed.documents(undefined as never);
    const body = verify?.localized["body"]?.["el"]?.value as {
      root: { children: { type: string; children: { text: string }[] }[] };
    };
    expect(body.root.children.map((block) => block.type)).toEqual(["paragraph", "paragraph"]);
    expect(body.root.children[1]?.children[0]?.text).toBe(
      DEFAULT_EMAIL_TEMPLATES["verify-email"]["el"]?.body[1],
    );
  });

  it("uses only each type's variables, which the collection's description lists", async () => {
    expect(EMAIL_VARIABLES).toEqual(DEFAULT_EMAIL_VARIABLES);
    // The layouts' types and the collection's are one list (T99, D122).
    expect([...EMAIL_TYPES]).toEqual([...LAYOUT_TYPES]);
    for (const type of EMAIL_TYPES) {
      for (const name of EMAIL_VARIABLES[type]) {
        expect(EmailTemplates.admin?.description).toContain(`{{${name}}}`);
      }
    }
    const documents = await emailTemplatesSeed.documents(undefined as never);
    for (const document of documents) {
      const type = document.shared?.["type"]?.value as (typeof EMAIL_TYPES)[number];
      for (const field of ["subject", "preheader", "heading", "body", "cta"]) {
        for (const [locale, entry] of Object.entries(document.localized[field] ?? {})) {
          expect(emailVariablesProblem(entry.value, type), `${type}.${field}.${locale}`).toBeNull();
        }
      }
    }
  });
});

describe("email-templates variable validation and constrained editor (M9 T138, GAP-04)", () => {
  const baseOptions = (extra: Record<string, unknown> = {}) =>
    ({
      required: true,
      req: { context: {}, payload: { config: {} }, t: (key: string) => key },
      ...extra,
    }) as never;

  it("uses emailEditor on body and keeps validation refusal reasons in production", () => {
    const body = named("body") as { editor?: unknown; validate?: unknown } | undefined;
    expect(body?.editor).toBe(emailEditor);
    expect(body?.validate).toBe(validateEmailRichText);
    expect(EmailTemplates.hooks?.afterError).toContain(keepRefusalReason);
  });

  it("allows known {{variables}} and rejects unknown or malformed ones in text fields, including partial PATCH", async () => {
    expect(
      validateEmailText(
        "Order {{orderNumber}} confirmed ({{total}})",
        baseOptions({ data: { type: "order-placed" } }),
      ),
    ).toBe(true);
    // Partial PATCH omits data.type; beforeChange stashes originalDoc.type on req.context.
    const patchReq = { context: {}, payload: { config: {} }, t: (key: string) => key };
    for (const hook of EmailTemplates.hooks?.beforeChange ?? []) {
      await hook({
        collection: EmailTemplates,
        data: { subject: "Order {{orderNum}} confirmed" },
        operation: "update",
        originalDoc: { id: 5, type: "order-placed" },
        req: patchReq,
      } as never);
    }
    expect(
      validateEmailText(
        "Order {{orderNum}} confirmed",
        baseOptions({ id: 5, data: {}, req: patchReq }),
      ),
    ).toBe(
      'Unknown e-mail variable {{orderNum}} for "order-placed". Allowed: {{email}}, {{orderNumber}}, {{total}}.',
    );
    expect(
      validateEmailText("Empty {{}} placeholder", baseOptions({ data: { type: "welcome" } })),
    ).toBe('Unknown e-mail variable {{}} for "welcome". Allowed: {{email}}.');
    // Single braces are ordinary punctuation, not placeholders.
    expect(
      validateEmailText("Order {ref} for {{email}}", baseOptions({ data: { type: "welcome" } })),
    ).toBe(true);
  });

  it("validates {{variables}} inside Lexical body documents (including findByID fallback)", async () => {
    const findByID = vi.fn().mockResolvedValue({ id: 8, type: "order-shipped" });
    const liveReq = { context: {}, payload: { config: {}, findByID }, t: (key: string) => key };
    expect(
      await validateEmailRichText(
        paragraphs(["Hello {{email}}, your refund of {{amount}} is on the way."]),
        baseOptions({ data: { type: "refund-issued" } }),
      ),
    ).toBe(true);
    expect(
      await validateEmailRichText(
        paragraphs(["Hello {{email}}, your {{trackingCode}} is ready."]),
        baseOptions({ id: 8, data: {}, req: liveReq }),
      ),
    ).toBe(
      'Unknown e-mail variable {{trackingCode}} for "order-shipped". Allowed: {{email}}, {{orderNumber}}.',
    );
    expect(findByID).toHaveBeenCalledWith(
      expect.objectContaining({ collection: "email-templates", id: 8, select: { type: true } }),
    );
  });
});

describe("the e-mails' theme matches @shopblok/ui tokens", () => {
  it.each(Object.entries(THEME_TOKENS))("%s matches --%s", (key, token) => {
    const found = colors.find((color) => color.name === token);
    expect(found?.value).toBe(theme[key as keyof typeof THEME_TOKENS]);
  });
});
