import { readFileSync } from "node:fs";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

import {
  BUILT_IN,
  createEmailCopy,
  EMAIL_TYPES,
  EMAIL_VARIABLES,
  fillVariables,
  languageFrom,
  lexicalToText,
  type StoredTemplate,
  type TemplateSource,
} from "../email-copy";
import { sendStorefrontLink } from "../storefront-mail";
import { paragraphs } from "@shopblok/emails";

/**
 * T70 (D84): the e-mails' copy from Payload, the built-in English when Payload does not answer,
 * the variables and the Lexical walker. The shared fixture is what the storefront's seed writes.
 */

type FixtureCopy = {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  cta: string;
};
const fixture = JSON.parse(
  readFileSync(require.resolve("@shopblok/fixtures/email/templates.json"), "utf8"),
) as {
  variables: Record<string, string[]>;
  templates: Record<string, Record<string, FixtureCopy>>;
};

const paragraph = (...children: unknown[]) => ({ type: "paragraph", children });
const text = (value: string) => ({ type: "text", text: value });
const lexical = (...children: unknown[]) => ({ root: { type: "root", children } });

/** Greek copy as Payload answers it for `locale=el`. */
const greek: StoredTemplate = {
  subject: "Επιβεβαιώστε τη διεύθυνση e-mail σας",
  preheader: "Ένα κλικ.",
  heading: "Επιβεβαιώστε τη διεύθυνση",
  body: lexical(paragraph(text("Η διεύθυνση {{email}} είναι δική σας;"))),
  cta: "Επιβεβαίωση",
};

describe("the shared copy (fixture)", () => {
  it("has the built-in English the storefront seeds, and the same variables per type", () => {
    expect(Object.keys(fixture.templates).sort()).toEqual([...EMAIL_TYPES].sort());
    for (const type of EMAIL_TYPES) {
      expect(BUILT_IN[type]).toEqual(fixture.templates[type]?.["en"]);
      expect(EMAIL_VARIABLES[type]).toEqual(fixture.variables[type]);
    }
  });

  it("uses only each type's variables, in every language", () => {
    for (const type of EMAIL_TYPES) {
      for (const copy of Object.values(fixture.templates[type] ?? {})) {
        const all = [copy.subject, copy.preheader, copy.heading, ...copy.body, copy.cta].join(" ");
        for (const [, name] of all.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) {
          expect(EMAIL_VARIABLES[type]).toContain(name);
        }
      }
    }
  });
});

describe("lexicalToText", () => {
  it("writes paragraphs and headings as blocks, lists as lines, links with their URL", () => {
    const document = lexical(
      { type: "heading", tag: "h2", children: [text("Hello")] },
      paragraph(
        text("Open "),
        { type: "link", fields: { url: "https://example.com/a" }, children: [text("this page")] },
        { type: "linebreak" },
        text("today."),
      ),
      {
        type: "list",
        listType: "bullet",
        children: [
          { type: "listitem", children: [text("one")] },
          {
            type: "listitem",
            children: [
              {
                type: "list",
                listType: "number",
                children: [{ type: "listitem", children: [text("a")] }],
              },
            ],
          },
          { type: "listitem", children: [text("two")] },
        ],
      },
      paragraph(),
    );
    expect(lexicalToText(document)).toBe(
      "Hello\n\nOpen this page (https://example.com/a)\ntoday.\n\n- one\n  1. a\n- two",
    );
  });

  it("gives an empty text for anything that is not Lexical", () => {
    expect(lexicalToText(null)).toBe("");
    expect(lexicalToText("text")).toBe("");
    expect(lexicalToText({ root: null })).toBe("");
  });
});

describe("fillVariables", () => {
  it("fills the type's variables and leaves any other as text", () => {
    expect(
      fillVariables("Hi {{ email }}, {{orderNumber}} {{unknown}}", ["email"], {
        email: "anna@example.com",
        orderNumber: "1042",
      }),
    ).toBe("Hi anna@example.com, {{orderNumber}} {{unknown}}");
  });

  it("puts a value with markup in as text, and does not fill a value's own braces", () => {
    // Plain text: `@shopblok/emails` escapes it once, when it writes the HTML (M6 T98; PR 92
    // review, item 1).
    expect(
      fillVariables("To {{email}}", ["email", "code"], {
        email: "o'brien+<b>&</b>@example.com {{code}}",
        code: "secret",
      }),
    ).toBe("To o'brien+<b>&</b>@example.com {{code}}");
  });
});

describe("languageFrom", () => {
  it("takes a language code's shape from the metadata, else English", () => {
    expect(languageFrom({ market: "", language: "el" })).toBe("el");
    for (const metadata of [
      undefined,
      null,
      {},
      { language: "EL" },
      { language: "el&x=1" },
      { language: 3 },
    ]) {
      expect(languageFrom(metadata)).toBe("en");
    }
  });
});

describe("createEmailCopy", () => {
  const values = { email: "anna@example.com", code: "c0de" };

  it("uses Payload's copy in the language asked for, with the variables filled", async () => {
    const source = jest.fn<ReturnType<TemplateSource>, Parameters<TemplateSource>>(
      async () => greek,
    );
    const copy = await createEmailCopy({ source }).copyFor("verify-email", "el", values);
    expect(source).toHaveBeenCalledWith("verify-email", "el", 2_000);
    expect(copy).toEqual({
      subject: "Επιβεβαιώστε τη διεύθυνση e-mail σας",
      preheader: "Ένα κλικ.",
      heading: "Επιβεβαιώστε τη διεύθυνση",
      text: "Η διεύθυνση anna@example.com είναι δική σας;",
      cta: "Επιβεβαίωση",
      language: "el",
      source: "payload",
      // The copy as written, for the HTML layouts (M6 D121): the variables are not filled here.
      template: { ...greek, body: greek.body },
    });
  });

  it("hands the layouts the built-in English body as paragraphs when Payload's is empty (D121)", async () => {
    const source = async () => ({ ...greek, body: lexical(paragraph(text("  "))) });
    const copy = await createEmailCopy({ source }).copyFor("verify-email", "el", values);
    expect(copy.template.body).toEqual(paragraphs(BUILT_IN["verify-email"].body));
    expect(copy.text).toBe(
      "Hello,\n\nPlease confirm that anna@example.com is your address by opening the link below. The link works once.",
    );
  });

  it("asks Payload once for e-mails that miss the same key at the same time", async () => {
    let answer: (template: StoredTemplate) => void = () => undefined;
    const source = jest.fn<ReturnType<TemplateSource>, Parameters<TemplateSource>>(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const reader = createEmailCopy({ source });
    const both = Promise.all([
      reader.copyFor("verify-email", "el", values),
      reader.copyFor("verify-email", "el", values),
    ]);
    answer(greek);
    const [first, second] = await both;
    expect(source).toHaveBeenCalledTimes(1);
    expect(first.subject).toBe(greek.subject);
    expect(second.subject).toBe(greek.subject);
  });

  it("keeps at most maxEntries answers, dropping the oldest (the language is the client's)", async () => {
    const source = jest.fn<ReturnType<TemplateSource>, Parameters<TemplateSource>>(
      async () => greek,
    );
    const reader = createEmailCopy({ source, maxEntries: 3 });
    for (const language of ["aa", "bb", "cc", "dd"]) {
      await reader.copyFor("verify-email", language, values);
    }
    expect(reader.size()).toBe(3);
    await reader.copyFor("verify-email", "dd", values);
    expect(source).toHaveBeenCalledTimes(4);
    await reader.copyFor("verify-email", "aa", values);
    expect(source).toHaveBeenCalledTimes(5);
  });

  it("keeps an answer 5 minutes per type and language, then asks again", async () => {
    let time = 0;
    const source = jest.fn<ReturnType<TemplateSource>, Parameters<TemplateSource>>(
      async () => greek,
    );
    const reader = createEmailCopy({ source, now: () => time });
    await reader.copyFor("verify-email", "el", values);
    time = 5 * 60_000 - 1;
    await reader.copyFor("verify-email", "el", values);
    expect(source).toHaveBeenCalledTimes(1);
    await reader.copyFor("verify-email", "de", values);
    expect(source).toHaveBeenCalledTimes(2);
    time = 5 * 60_000;
    await reader.copyFor("verify-email", "el", values);
    expect(source).toHaveBeenCalledTimes(3);
  });

  it("sends the built-in English when Payload fails, and asks again next time", async () => {
    const warn = jest.fn();
    const source = jest.fn<ReturnType<TemplateSource>, Parameters<TemplateSource>>(async () => {
      throw new Error("GET /email-templates: Payload did not answer (fetch failed)");
    });
    const reader = createEmailCopy({ source, warn });
    const copy = await reader.copyFor("password-reset", "el", values);
    expect(copy).toMatchObject({
      subject: "Reset your password",
      language: "en",
      source: "built-in",
    });
    expect(copy.text).toContain("anna@example.com");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("goes out in English"));
    await reader.copyFor("password-reset", "el", values);
    expect(source).toHaveBeenCalledTimes(2);
  });

  it("does not wait for a Payload that never answers past its time-out", async () => {
    const source: TemplateSource = () => new Promise(() => undefined);
    const started = Date.now();
    const copy = await createEmailCopy({ source, timeoutMs: 100 }).copyFor("order-transfer", "de", {
      email: "anna@example.com",
      orderNumber: "1042",
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(copy).toMatchObject({
      subject: "Order 1042: confirm the move to an account",
      source: "built-in",
    });
  }, 2_000);

  it("falls back wholly to built-in English when a non-English template is incomplete or missing", async () => {
    const partial = createEmailCopy({ source: async () => ({ ...greek, cta: "", body: null }) });
    const copy = await partial.copyFor("verify-email", "el", values);
    expect(copy).toMatchObject({
      subject: "Confirm your e-mail address",
      cta: "Confirm my address",
      language: "en",
      source: "built-in",
    });
    expect(copy.text).toBe(
      "Hello,\n\nPlease confirm that anna@example.com is your address by opening the link below. The link works once.",
    );
    const none = await createEmailCopy({ source: async () => null }).copyFor(
      "verify-email",
      "el",
      values,
    );
    expect(none).toMatchObject({
      subject: "Confirm your e-mail address",
      language: "en",
      source: "built-in",
    });
  });
});

describe("sendStorefrontLink with Payload down (T70)", () => {
  it("still sends the link, with the English copy", async () => {
    const createNotifications = jest.fn();
    const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const container = {
      hasRegistration: () => false,
      resolve: (key: string) =>
        key === ContainerRegistrationKeys.CONFIG_MODULE
          ? { admin: { storefrontUrl: "https://shop.example" } }
          : key === Modules.NOTIFICATION
            ? { createNotifications }
            : key === Modules.STORE
              ? { listStores: async () => [{ name: "Shopbloks Starter" }] }
              : logger,
    };
    await sendStorefrontLink(container as never, {
      to: "anna@example.com",
      template: "customer-password-reset",
      type: "password-reset",
      metadata: { market: "/us", language: "en" },
      path: "/reset-password",
      query: { token: "t" },
      idempotencyKey: "reset-1",
    });
    expect(createNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "anna@example.com",
        template: "customer-password-reset",
        data: expect.objectContaining({
          url: "https://shop.example/us/reset-password?token=t",
          subject: "Reset your password",
          heading: "Reset your password",
          language: "en",
        }),
        // M6 (D121): the same copy laid out by @shopblok/emails, for the Resend provider.
        content: expect.objectContaining({
          subject: "Reset your password",
          html: expect.stringContaining('href="https://shop.example/us/reset-password?token=t"'),
          text: expect.stringContaining(
            "Choose a new password:\nhttps://shop.example/us/reset-password?token=t",
          ),
        }),
      }),
    );
  });
});
