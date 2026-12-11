import { describe, expect, it } from "vitest";
import { copyFromTemplate } from "./copy";
import { lexicalToText, paragraphs } from "./rich-text";

const english = {
  subject: "Confirm your subscription",
  preheader: "One click left.",
  heading: "Confirm",
  body: ["Hello,", "Press the button."],
  cta: "Confirm",
};

describe("copyFromTemplate: a stored template with the seed's English in its gaps (both apps)", () => {
  it("takes every field Payload has, in its language", () => {
    const body = paragraphs(["Γεια σας,"]);
    const result = copyFromTemplate(
      { subject: "Επιβεβαίωση", preheader: "Ένα κλικ.", heading: "Επιβεβαίωση", body, cta: "Πάτα" },
      english,
      "el",
    );
    expect(result).toEqual({
      copy: {
        subject: "Επιβεβαίωση",
        preheader: "Ένα κλικ.",
        heading: "Επιβεβαίωση",
        body,
        cta: "Πάτα",
      },
      language: "el",
      source: "payload",
    });
  });

  it("keeps an optional blank preheader empty on a complete non-English template without mixing English", () => {
    const body = paragraphs(["Γεια σας,"]);
    const result = copyFromTemplate(
      { subject: "Επιβεβαίωση", preheader: "  ", heading: "Επιβεβαίωση", body, cta: "Πάτα" },
      english,
      "el",
    );
    expect(result).toEqual({
      copy: {
        subject: "Επιβεβαίωση",
        preheader: "",
        heading: "Επιβεβαίωση",
        body,
        cta: "Πάτα",
      },
      language: "el",
      source: "payload",
    });
  });

  it("falls back wholly to English when a non-English template misses a required field (LOG-19)", () => {
    for (const stored of [
      { subject: "Επιβεβαίωση", preheader: "  ", heading: null, body: paragraphs([""]) },
      { subject: "تأكيد", heading: "تأكيد", body: paragraphs(["مرحبا"]), cta: "  " },
      { subject: "تأكيد", heading: "تأكيد", body: paragraphs([""]), cta: "تأكيد" },
    ]) {
      const result = copyFromTemplate(stored, english, "ar");
      expect(result.language).toBe("en");
      expect(result.source).toBe("built-in");
      expect(result.copy.subject).toBe(english.subject);
      expect(result.copy.preheader).toBe(english.preheader);
      expect(result.copy.heading).toBe(english.heading);
      expect(lexicalToText(result.copy.body)).toBe("Hello,\n\nPress the button.");
      expect(result.copy.cta).toBe(english.cta);
    }
  });

  it("fills empty fields with English when the requested language is English", () => {
    const result = copyFromTemplate(
      { subject: "Custom subject", preheader: "  ", heading: null, body: paragraphs([""]) },
      english,
      "en",
    );
    expect(result.language).toBe("en");
    expect(result.source).toBe("payload");
    expect(result.copy.subject).toBe("Custom subject");
    expect(result.copy.preheader).toBe(english.preheader);
    expect(result.copy.heading).toBe(english.heading);
    expect(lexicalToText(result.copy.body)).toBe("Hello,\n\nPress the button.");
    expect(result.copy.cta).toBe(english.cta);
  });

  it("is wholly the built-in English, in English, without a stored subject or without a template", () => {
    for (const stored of [null, undefined, { heading: "Επιβεβαίωση", cta: "Πάτα" }]) {
      const result = copyFromTemplate(stored, english, "el");
      expect(result.language).toBe("en");
      expect(result.source).toBe("built-in");
      expect(result.copy.subject).toBe(english.subject);
      expect(result.copy.heading).toBe(english.heading);
      expect(result.copy.cta).toBe(english.cta);
    }
  });
});
