import type { BlocksField, CollectionBeforeDeleteHook, RichTextField } from "payload";
import { describe, expect, it, vi } from "vitest";
import { EmailTemplates } from "./collections/email-templates";
import { formEmailsField } from "./form-emails";
import { formBuilder, keepFormWithSubmissions } from "./forms";
import { SiteSettings } from "./globals/site-settings";

// D81 (T67): a form with submissions is not deleted, so visitors' answers never go with it.

function remove(submissions: number) {
  const count = vi.fn().mockResolvedValue({ totalDocs: submissions });
  const run = keepFormWithSubmissions({
    id: 7,
    req: { payload: { count } },
  } as unknown as Parameters<CollectionBeforeDeleteHook>[0]);
  return { run, count };
}

describe("keepFormWithSubmissions", () => {
  it("refuses to delete a form with submissions, and says how", async () => {
    const { run, count } = remove(1);
    await expect(run).rejects.toThrow(/has a submission: an admin deletes them/);
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: "form-submissions",
        where: { form: { equals: 7 } },
        overrideAccess: true,
      }),
    );
    await expect(remove(3).run).rejects.toThrow(/has 3 submissions/);
  });

  it("lets a form without submissions be deleted", async () => {
    await expect(remove(0).run).resolves.toBeUndefined();
  });
});

describe("restricted Lexical editors (S14)", () => {
  it("sets explicit editors on form confirmationMessage, message block, form emails, email templates, and site settings", () => {
    const config = formBuilder({ collections: [], globals: [] } as never);
    const forms = config.collections?.find((collection) => collection.slug === "forms");
    const confirmation = forms?.fields.find(
      (field) => "name" in field && field.name === "confirmationMessage",
    ) as RichTextField | undefined;
    expect(confirmation?.editor).toBeDefined();

    const blocks = forms?.fields.find((field) => "name" in field && field.name === "fields") as
      BlocksField | undefined;
    const messageBlock = blocks?.blocks.find((block) => block.slug === "message");
    const messageField = messageBlock?.fields.find(
      (field) => "name" in field && field.name === "message",
    ) as RichTextField | undefined;
    expect(messageField?.editor).toBeDefined();

    const formEmailMessage = formEmailsField.fields.find(
      (field) => "name" in field && field.name === "message",
    ) as RichTextField | undefined;
    expect(formEmailMessage?.editor).toBeDefined();

    const templateBody = EmailTemplates.fields.find(
      (field) => "name" in field && field.name === "body",
    ) as RichTextField | undefined;
    expect(templateBody?.editor).toBeDefined();

    const tabs = SiteSettings.fields.find((field) => field.type === "tabs");
    const productTab =
      tabs && "tabs" in tabs ? tabs.tabs.find((tab) => tab.label === "Product page") : undefined;
    const delivery = productTab?.fields.find(
      (field) => "name" in field && field.name === "deliveryAndReturns",
    ) as RichTextField | undefined;
    expect(delivery?.editor).toBeDefined();
  });
});
